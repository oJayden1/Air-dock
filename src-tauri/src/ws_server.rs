use std::net::SocketAddr;

use air_dock_core::protocol::{
    Capability, DevicePlatform, PairChallengePayload, PairResultPayload, ProtocolMessage,
    TransportKind,
};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::net::TcpListener;
use tokio_tungstenite::{accept_async, tungstenite::Message};
use uuid::Uuid;

use crate::{AppState, PeerDeviceDto, PendingPairSession};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncomingPairRequestDto {
    pub session_id: String,
    pub from_device_id: String,
    pub from_name: String,
    pub from_host: String,
    pub from_platform: DevicePlatform,
    pub pin: String,
    pub expires_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportLogDto {
    pub level: String,
    pub message: String,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn generate_six_digit_pin() -> String {
    let bytes = *Uuid::new_v4().as_bytes();
    let val = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    let pin = 100_000 + (val % 900_000);
    format!("{pin:06}")
}

/// Starts the local-only WebSocket server bound to `0.0.0.0:port` for direct
/// Wi-Fi, hotspot, or USB-tethered peer connections (zero STUN/TURN or cloud relay).
pub async fn run_local_ws_server(app: AppHandle, port: u16) -> Result<(), String> {
    let addr = format!("0.0.0.0:{port}");
    let listener = TcpListener::bind(&addr)
        .await
        .map_err(|e| format!("failed to bind local ws server on {addr}: {e}"))?;

    loop {
        let (stream, peer_addr) = listener
            .accept()
            .await
            .map_err(|e| format!("ws accept error: {e}"))?;

        let app_clone = app.clone();
        tokio::spawn(async move {
            handle_peer_connection(app_clone, stream, peer_addr).await;
        });
    }
}

async fn handle_peer_connection(
    app: AppHandle,
    stream: tokio::net::TcpStream,
    peer_addr: SocketAddr,
) {
    let Ok(mut ws_stream) = accept_async(stream).await else {
        return;
    };

    let peer_ip = peer_addr.ip().to_string();

    while let Some(Ok(msg)) = ws_stream.next().await {
        if let Message::Text(text) = msg {
            let Ok(protocol_msg) = serde_json::from_str::<ProtocolMessage>(&text) else {
                continue;
            };

            match protocol_msg {
                ProtocolMessage::PairRequest(req) => {
                    let session_id = Uuid::new_v4().to_string();
                    let pin = generate_six_digit_pin();
                    let expires_at_ms = now_ms().saturating_add(120_000);

                    let local_device_id = {
                        let state = app.state::<AppState>();
                        if let Ok(mut map) = state.pending_pins.lock() {
                            map.insert(
                                session_id.clone(),
                                PendingPairSession {
                                    device_id: req.from_device_id.clone(),
                                    pin: pin.clone(),
                                    name: req.from_name.clone(),
                                    host: peer_ip.clone(),
                                    platform: req.from_platform.clone(),
                                    cert_fingerprint: req.cert_fingerprint.clone(),
                                    accepted_by_user: false,
                                },
                            );
                        }
                        state.local_device_id.clone()
                    };

                    // Immediately surface the 6-digit PIN popup on this receiving device
                    let incoming_dto = IncomingPairRequestDto {
                        session_id: session_id.clone(),
                        from_device_id: req.from_device_id.clone(),
                        from_name: req.from_name.clone(),
                        from_host: peer_ip.clone(),
                        from_platform: req.from_platform.clone(),
                        pin: pin.clone(),
                        expires_at_ms,
                    };
                    let _ = app.emit("airdock://incoming-pair-request", incoming_dto);
                    let _ = app.emit(
                        "airdock://log",
                        TransportLogDto {
                            level: "info".into(),
                            message: format!(
                                "Incoming pair request from {} ({}). PIN: {}",
                                req.from_name, peer_ip, pin
                            ),
                        },
                    );

                    // Send PairChallenge back to the requesting peer
                    let challenge = ProtocolMessage::PairChallenge(PairChallengePayload {
                        session_id,
                        target_device_id: local_device_id,
                        pin_hint_length: 6,
                        expires_at_ms,
                    });
                    if let Ok(json) = serde_json::to_string(&challenge) {
                        let _ = ws_stream.send(Message::Text(json.into())).await;
                    }
                }

                ProtocolMessage::PairVerify(verify) => {
                    let state = app.state::<AppState>();
                    let verification = state.pending_pins.lock().ok().and_then(|mut map| {
                        let entry = map.get(&verify.session_id)?.clone();
                        let matches = entry.pin == verify.pin.trim();
                        if matches {
                            map.remove(&verify.session_id);
                        }
                        Some((entry, matches))
                    });

                    let (accepted, reason) = match verification {
                        Some((entry, true)) => {
                            let peer_dto = PeerDeviceDto {
                                device_id: entry.device_id.clone(),
                                name: entry.name.clone(),
                                platform: entry.platform.clone(),
                                host: entry.host.clone(),
                                port: 47821,
                                transport: TransportKind::Wifi,
                                cert_fingerprint: entry.cert_fingerprint.clone(),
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
                                paired: true,
                                connected: true,
                                battery: None,
                            };

                            if let Ok(mut list) = state.devices.lock() {
                                if let Some(existing) =
                                    list.iter_mut().find(|d| d.device_id == peer_dto.device_id)
                                {
                                    *existing = peer_dto.clone();
                                } else {
                                    list.push(peer_dto.clone());
                                }
                            }

                            let _ = app.emit("airdock://device-discovered", peer_dto);
                            let _ = app.emit(
                                "airdock://log",
                                TransportLogDto {
                                    level: "info".into(),
                                    message: format!(
                                        "Paired with {} ({}) via 6-digit PIN.",
                                        entry.name, entry.host
                                    ),
                                },
                            );
                            (true, None)
                        }
                        Some((entry, false)) => {
                            let msg = format!(
                                "PIN mismatch from {} ({}): received '{}', expected 6-digit PIN.",
                                entry.name,
                                entry.host,
                                verify.pin.trim()
                            );
                            eprintln!("[airdock-pair] {msg}");
                            let _ = app.emit(
                                "airdock://log",
                                TransportLogDto {
                                    level: "warn".into(),
                                    message: msg,
                                },
                            );
                            (false, Some("Incorrect 6-digit PIN.".to_string()))
                        }
                        None => {
                            let msg = format!(
                                "Pairing session '{}' expired or unknown from {}.",
                                verify.session_id, peer_ip
                            );
                            eprintln!("[airdock-pair] {msg}");
                            let _ = app.emit(
                                "airdock://log",
                                TransportLogDto {
                                    level: "warn".into(),
                                    message: msg,
                                },
                            );
                            (
                                false,
                                Some("Pairing session expired or invalid.".to_string()),
                            )
                        }
                    };

                    let result_payload = PairResultPayload {
                        session_id: verify.session_id,
                        device_id: state.local_device_id.clone(),
                        accepted,
                        reason,
                        paired_at_ms: now_ms(),
                    };

                    let _ = app.emit("airdock://pair-result", result_payload.clone());

                    let reply = ProtocolMessage::PairResult(result_payload);
                    if let Ok(json) = serde_json::to_string(&reply) {
                        let _ = ws_stream.send(Message::Text(json.into())).await;
                    }
                }

                ProtocolMessage::ClipboardSync(clip) => {
                    #[cfg(desktop)]
                    {
                        let state = app.state::<AppState>();
                        let _ = state.clipboard_bridge.write_remote_text(&clip.text);
                    }
                    let _ = app.emit("airdock://clipboard", clip);
                }

                ProtocolMessage::NotificationPush(notif) => {
                    #[cfg(desktop)]
                    {
                        let _ = crate::desktop::notifications::show_windows_toast(&app, &notif);
                    }
                    let _ = app.emit("airdock://notification", notif);
                }

                ProtocolMessage::CallState(call) => {
                    #[cfg(desktop)]
                    {
                        let _ = crate::desktop::smtc::handle_call_state(&call.phase);
                    }
                    let _ = app.emit("airdock://call-state", call);
                }

                ProtocolMessage::UrlOpen(url_msg) => {
                    #[cfg(desktop)]
                    {
                        let _ = crate::desktop::url_handler::open_url_in_default_browser(
                            &url_msg.url,
                        );
                    }
                    let _ = app.emit("airdock://url-open", url_msg);
                }

                _ => {}
            }
        } else if let Message::Binary(bin) = msg {
            #[cfg(desktop)]
            {
                let state = app.state::<AppState>();
                state.scrcpy_manager.push_incoming_frame(bin.to_vec());
            }
            #[cfg(not(desktop))]
            {
                let _ = bin;
            }
        }
    }
}
