pub mod discovery;
pub mod ws_server;

#[cfg(desktop)]
pub mod desktop;

pub use air_dock_core::{protocol, tls, transfer};

use std::collections::HashMap;
use std::sync::Mutex;

use air_dock_android_bridge::AndroidBridgeStatus;
use futures_util::{SinkExt, StreamExt};
use protocol::{
    BatteryTelemetryPayload, Capability, DevicePlatform, MediaAction, PairChallengePayload,
    PairRequestPayload, PairResultPayload, PairVerifyPayload, ProtocolMessage, TransportKind,
    DEFAULT_FILE_CHUNK_SIZE,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tls::is_valid_six_digit_pin;
use tokio::net::TcpStream;
use tokio_tungstenite::{connect_async, tungstenite::Message, MaybeTlsStream, WebSocketStream};
use transfer::chunk_bytes;
use uuid::Uuid;

#[cfg(desktop)]
use air_dock_core::{
    protocol::{CallPhase, NotificationPushPayload},
    scrcpy_protocol::{MirrorInputEvent, VideoCodec},
};
#[cfg(desktop)]
use desktop::{
    clipboard::WindowsClipboardBridge,
    notifications::show_windows_toast,
    scrcpy::{MirrorSessionInfo, ScrcpyManager},
    smtc::{dispatch_windows_media_action, handle_call_state},
    url_handler::open_url_in_default_browser,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeerDeviceDto {
    pub device_id: String,
    pub name: String,
    pub platform: DevicePlatform,
    pub host: String,
    pub port: u16,
    pub transport: TransportKind,
    pub cert_fingerprint: String,
    pub capabilities: Vec<Capability>,
    pub paired: bool,
    pub connected: bool,
    pub battery: Option<BatteryTelemetryPayload>,
}

#[derive(Debug, Clone)]
pub struct PendingPairSession {
    pub device_id: String,
    pub pin: String,
    pub name: String,
    pub host: String,
    pub platform: DevicePlatform,
    pub cert_fingerprint: String,
    pub accepted_by_user: bool,
}

type OutboundWs = WebSocketStream<MaybeTlsStream<TcpStream>>;

pub struct AppState {
    pub local_device_id: String,
    pub local_device_name: String,
    pub cert_fingerprint: String,
    pub pending_pins: Mutex<HashMap<String, PendingPairSession>>,
    pub outbound_pair_sockets: tokio::sync::Mutex<HashMap<String, OutboundWs>>,
    pub devices: Mutex<Vec<PeerDeviceDto>>,
    #[cfg(desktop)]
    pub clipboard_bridge: WindowsClipboardBridge,
    #[cfg(desktop)]
    pub scrcpy_manager: ScrcpyManager,
}

fn local_platform() -> DevicePlatform {
    #[cfg(target_os = "android")]
    {
        DevicePlatform::Android
    }
    #[cfg(not(target_os = "android"))]
    {
        DevicePlatform::Windows
    }
}

#[tauri::command]
fn get_local_devices(state: State<'_, AppState>) -> Vec<PeerDeviceDto> {
    state.devices.lock().map(|d| d.clone()).unwrap_or_default()
}

#[tauri::command]
async fn start_pairing(
    device_id: String,
    state: State<'_, AppState>,
) -> Result<PairChallengePayload, String> {
    let peer = state
        .devices
        .lock()
        .ok()
        .and_then(|list| list.iter().find(|d| d.device_id == device_id).cloned())
        .ok_or_else(|| format!("Unknown device: {device_id}"))?;

    let ws_url = format!("ws://{}:{}", peer.host, peer.port);
    let (mut ws, _) = connect_async(&ws_url)
        .await
        .map_err(|e| format!("Failed to connect to {ws_url}: {e}"))?;

    let req = ProtocolMessage::PairRequest(PairRequestPayload {
        from_device_id: state.local_device_id.clone(),
        from_name: state.local_device_name.clone(),
        from_platform: local_platform(),
        cert_fingerprint: state.cert_fingerprint.clone(),
    });
    let json = serde_json::to_string(&req).map_err(|e| e.to_string())?;
    ws.send(Message::Text(json.into()))
        .await
        .map_err(|e| format!("Failed to send pair_request: {e}"))?;

    while let Some(Ok(msg)) = ws.next().await {
        if let Message::Text(txt) = msg {
            if let Ok(ProtocolMessage::PairChallenge(challenge)) =
                serde_json::from_str::<ProtocolMessage>(&txt)
            {
                let mut sockets = state.outbound_pair_sockets.lock().await;
                sockets.insert(challenge.session_id.clone(), ws);
                return Ok(challenge);
            }
        }
    }

    Err(format!("Peer at {ws_url} closed connection before sending pair_challenge"))
}

#[tauri::command]
async fn verify_pairing_pin(
    app: AppHandle,
    device_id: String,
    session_id: String,
    pin: String,
    state: State<'_, AppState>,
) -> Result<PairResultPayload, String> {
    if !is_valid_six_digit_pin(&pin) {
        return Ok(PairResultPayload {
            session_id,
            device_id,
            accepted: false,
            reason: Some("PIN must be 6 digits".into()),
            paired_at_ms: 0,
        });
    }

    let mut ws = {
        let mut sockets = state.outbound_pair_sockets.lock().await;
        sockets
            .remove(&session_id)
            .ok_or_else(|| "Pairing session socket expired or missing".to_string())?
    };

    let verify_msg = ProtocolMessage::PairVerify(PairVerifyPayload {
        session_id: session_id.clone(),
        from_device_id: state.local_device_id.clone(),
        pin: pin.trim().to_string(),
    });
    let json = serde_json::to_string(&verify_msg).map_err(|e| e.to_string())?;
    ws.send(Message::Text(json.into()))
        .await
        .map_err(|e| format!("Failed to send pair_verify: {e}"))?;

    while let Some(Ok(msg)) = ws.next().await {
        if let Message::Text(txt) = msg {
            if let Ok(ProtocolMessage::PairResult(mut result)) =
                serde_json::from_str::<ProtocolMessage>(&txt)
            {
                result.device_id = device_id.clone();
                if result.accepted {
                    if let Ok(mut list) = state.devices.lock() {
                        if let Some(peer) = list.iter_mut().find(|d| d.device_id == device_id) {
                            peer.paired = true;
                            peer.connected = true;
                            let _ = app.emit("airdock://device-discovered", peer.clone());
                        }
                    }
                } else {
                    // Keep socket open so the user can retry the 6-digit PIN without restarting
                    let mut sockets = state.outbound_pair_sockets.lock().await;
                    sockets.insert(session_id.clone(), ws);
                }
                return Ok(result);
            }
        }
    }

    Err("Peer closed connection during PIN verification".to_string())
}

#[tauri::command]
fn respond_incoming_pair(
    app: AppHandle,
    session_id: String,
    accept: bool,
    state: State<'_, AppState>,
) -> Result<(), String> {
    if let Ok(mut map) = state.pending_pins.lock() {
        if accept {
            if let Some(entry) = map.get_mut(&session_id) {
                entry.accepted_by_user = true;
                let _ = app.emit(
                    "airdock://log",
                    ws_server::TransportLogDto {
                        level: "info".into(),
                        message: format!(
                            "Ready for {} ({}) to enter PIN {}.",
                            entry.name, entry.host, entry.pin
                        ),
                    },
                );
            }
        } else if let Some(entry) = map.remove(&session_id) {
            let _ = app.emit(
                "airdock://log",
                ws_server::TransportLogDto {
                    level: "info".into(),
                    message: format!("Dismissed pairing request from {}.", entry.name),
                },
            );
        }
    }
    Ok(())
}

#[tauri::command]
fn unpair_device(_device_id: String) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn send_clipboard(_target_device_id: String, _text: String) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn dismiss_notification(_target_device_id: String, _notification_id: String) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn trigger_ring_alert(_target_device_id: String, _active: bool) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn send_url_open(_target_device_id: String, _url: String) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn send_media_control(_target_device_id: String, action: MediaAction) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let _ = dispatch_windows_media_action(action);
    }
    #[cfg(not(desktop))]
    {
        let _ = action;
    }
    Ok(())
}

#[tauri::command]
fn send_file_bytes(
    _target_device_id: String,
    _file_name: String,
    _mime_type: String,
    bytes: Vec<u8>,
) -> Result<(usize, String), String> {
    let (chunks, sha256) = chunk_bytes(&bytes, DEFAULT_FILE_CHUNK_SIZE);
    Ok((chunks.len(), sha256))
}

#[tauri::command]
fn respond_file_offer(_transfer_id: String, _accept: bool) -> Result<(), String> {
    Ok(())
}

// --- Direct LAN IP fallback (when router blocks multicast mDNS) ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalEndpointDto {
    pub host: String,
    pub port: u16,
}

#[tauri::command]
fn get_local_endpoint() -> LocalEndpointDto {
    let host = std::net::UdpSocket::bind("0.0.0.0:0")
        .and_then(|sock| {
            sock.connect("192.0.2.1:80")?;
            sock.local_addr()
        })
        .map(|addr| addr.ip().to_string())
        .unwrap_or_else(|_| "127.0.0.1".to_string());

    LocalEndpointDto { host, port: 47821 }
}

#[tauri::command]
fn connect_by_ip(
    host: String,
    port: u16,
    state: State<'_, AppState>,
) -> Result<PeerDeviceDto, String> {
    let trimmed = host.trim().to_string();
    if trimmed.is_empty() {
        return Err("Host IP cannot be empty".into());
    }
    let peer = PeerDeviceDto {
        device_id: format!("ip-{trimmed}-{port}"),
        name: format!("Peer ({trimmed})"),
        platform: DevicePlatform::Android,
        host: trimmed,
        port,
        transport: TransportKind::Wifi,
        cert_fingerprint: "SHA256:PENDING".to_string(),
        capabilities: vec![
            Capability::Clipboard,
            Capability::Notifications,
            Capability::Ring,
            Capability::Battery,
            Capability::UrlOpen,
            Capability::Media,
            Capability::FileTransfer,
            Capability::ScreenMirror,
        ],
        paired: false,
        connected: false,
        battery: None,
    };
    if let Ok(mut list) = state.devices.lock() {
        if !list.iter().any(|d| d.device_id == peer.device_id) {
            list.push(peer.clone());
        }
    }
    Ok(peer)
}

// --- Android bridge permission/service commands ---

#[tauri::command]
async fn get_android_bridge_status(app: AppHandle) -> AndroidBridgeStatus {
    air_dock_android_bridge::get_status(&app).await
}

#[tauri::command]
async fn open_android_permission_settings(
    app: AppHandle,
    permission: String,
) -> Result<(), String> {
    air_dock_android_bridge::open_permission_settings(&app, permission).await
}

#[tauri::command]
async fn start_android_foreground_service(app: AppHandle) -> Result<bool, String> {
    air_dock_android_bridge::start_foreground_service(&app).await
}

// --- Desktop-only (Windows) commands: excluded from Android builds via #[cfg(desktop)] ---

#[cfg(desktop)]
#[tauri::command]
async fn start_screen_mirror(
    state: State<'_, AppState>,
    device_id: String,
    codec: VideoCodec,
) -> Result<MirrorSessionInfo, String> {
    state.scrcpy_manager.start_mirror(device_id, codec).await
}

#[cfg(desktop)]
#[tauri::command]
async fn send_mirror_input(
    state: State<'_, AppState>,
    event: MirrorInputEvent,
) -> Result<(), String> {
    state.scrcpy_manager.send_input(event).await
}

#[cfg(desktop)]
#[tauri::command]
fn write_local_clipboard(state: State<'_, AppState>, text: String) -> Result<(), String> {
    state.clipboard_bridge.write_remote_text(&text)
}

#[cfg(desktop)]
#[tauri::command]
fn show_mirrored_notification(
    app: tauri::AppHandle,
    notification: NotificationPushPayload,
) -> Result<(), String> {
    show_windows_toast(&app, &notification)
}

#[cfg(desktop)]
#[tauri::command]
fn handle_incoming_call_state(phase: CallPhase) -> Result<bool, String> {
    handle_call_state(&phase)
}

#[cfg(desktop)]
#[tauri::command]
fn open_link_on_device(url: String) -> Result<(), String> {
    open_url_in_default_browser(&url)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let device_id = Uuid::new_v4().to_string();
    let local_device_name = match local_platform() {
        DevicePlatform::Android => "Android Device".to_string(),
        DevicePlatform::Windows => "Windows PC".to_string(),
    };
    let tls_id = tls::generate_local_tls_identity(&device_id)
        .map(|id| id.fingerprint)
        .unwrap_or_else(|_| "SHA256:LOCAL".to_string());

    let state = AppState {
        local_device_id: device_id,
        local_device_name,
        cert_fingerprint: tls_id,
        pending_pins: Mutex::new(HashMap::new()),
        outbound_pair_sockets: tokio::sync::Mutex::new(HashMap::new()),
        devices: Mutex::new(Vec::new()),
        #[cfg(desktop)]
        clipboard_bridge: WindowsClipboardBridge::new(),
        #[cfg(desktop)]
        scrcpy_manager: ScrcpyManager::default(),
    };

    let builder = tauri::Builder::default()
        .manage(state)
        .plugin(air_dock_android_bridge::init())
        .setup(|app| {
            let ws_app = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(err) = ws_server::run_local_ws_server(ws_app.clone(), 47821).await {
                    let _ = ws_app.emit(
                        "airdock://log",
                        ws_server::TransportLogDto {
                            level: "error".into(),
                            message: err,
                        },
                    );
                }
            });

            #[cfg(desktop)]
            {
                let handle = app.handle().clone();
                let st = app.state::<AppState>();
                st.clipboard_bridge.start_watcher(handle);
            }
            Ok(())
        });

    #[cfg(desktop)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        get_local_devices,
        get_local_endpoint,
        connect_by_ip,
        start_pairing,
        verify_pairing_pin,
        respond_incoming_pair,
        unpair_device,
        send_clipboard,
        dismiss_notification,
        trigger_ring_alert,
        send_url_open,
        send_media_control,
        send_file_bytes,
        respond_file_offer,
        get_android_bridge_status,
        open_android_permission_settings,
        start_android_foreground_service,
        start_screen_mirror,
        send_mirror_input,
        write_local_clipboard,
        show_mirrored_notification,
        handle_incoming_call_state,
        open_link_on_device,
    ]);

    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        get_local_devices,
        get_local_endpoint,
        connect_by_ip,
        start_pairing,
        verify_pairing_pin,
        respond_incoming_pair,
        unpair_device,
        send_clipboard,
        dismiss_notification,
        trigger_ring_alert,
        send_url_open,
        send_media_control,
        send_file_bytes,
        respond_file_offer,
        get_android_bridge_status,
        open_android_permission_settings,
        start_android_foreground_service,
    ]);

    builder
        .run(tauri::generate_context!())
        .expect("error while running Air-dock Tauri application");
}
