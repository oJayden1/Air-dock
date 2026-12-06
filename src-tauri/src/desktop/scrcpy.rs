use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex};

use air_dock_core::protocol::{DEFAULT_FILE_CHUNK_SIZE as _};
use air_dock_core::scrcpy_protocol::{
    serialize_scrcpy_control, MirrorInputEvent, ScrcpyFrameHeader, VideoCodec,
};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::process::Command;
use tokio::sync::broadcast;
use tokio_tungstenite::{accept_async, tungstenite::Message};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MirrorSessionInfo {
    pub ws_url: String,
    pub codec: VideoCodec,
    pub adb_serial: String,
    pub scrcpy_port: u16,
}

#[derive(Default)]
pub struct ScrcpyManager {
    active_control_tx: Arc<Mutex<Option<tokio::sync::mpsc::Sender<Vec<u8>>>>>,
    active_adb_serial: Arc<Mutex<Option<String>>>,
}

impl ScrcpyManager {
    /// Resolves bundled `adb.exe` (or `adb`) from Tauri resources, falling back to `PATH`.
    pub fn resolve_adb_binary(app: &AppHandle) -> PathBuf {
        let bin_name = if cfg!(target_os = "windows") {
            "adb.exe"
        } else {
            "adb"
        };

        if let Ok(res_dir) = app.path().resource_dir() {
            let candidate = res_dir.join("binaries").join(bin_name);
            if candidate.exists() {
                return candidate;
            }
        }
        PathBuf::from(bin_name)
    }

    /// Resolves bundled `scrcpy-server` binary from Tauri resources.
    pub fn resolve_scrcpy_server(app: &AppHandle) -> PathBuf {
        if let Ok(res_dir) = app.path().resource_dir() {
            let candidate = res_dir.join("binaries").join("scrcpy-server");
            if candidate.exists() {
                return candidate;
            }
        }
        PathBuf::from("scrcpy-server")
    }

    /// Pairs a wireless Android device over local Wi-Fi/hotspot (`adb pair <ip:port> <code>`).
    pub async fn adb_pair(app: &AppHandle, address: &str, pairing_code: &str) -> Result<String, String> {
        let adb = Self::resolve_adb_binary(app);
        let output = Command::new(&adb)
            .args(["pair", address.trim(), pairing_code.trim()])
            .output()
            .await
            .map_err(|e| format!("failed to run adb pair: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        if output.status.success() {
            Ok(stdout.trim().to_string())
        } else {
            Err(format!("adb pair failed: {} {}", stdout, stderr))
        }
    }

    /// Connects to a local Wireless ADB endpoint (`adb connect <ip:port>`).
    pub async fn adb_connect(app: &AppHandle, address: &str) -> Result<String, String> {
        let adb = Self::resolve_adb_binary(app);
        let output = Command::new(&adb)
            .args(["connect", address.trim()])
            .output()
            .await
            .map_err(|e| format!("failed to run adb connect: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        if output.status.success() && !stdout.to_lowercase().contains("cannot connect") {
            Ok(stdout.trim().to_string())
        } else {
            Err(format!("adb connect failed: {}", stdout.trim()))
        }
    }

    /// Lists connected USB and Wireless ADB device serials (`adb devices`).
    pub async fn list_adb_devices(app: &AppHandle) -> Result<Vec<String>, String> {
        let adb = Self::resolve_adb_binary(app);
        let output = Command::new(&adb)
            .args(["devices"])
            .output()
            .await
            .map_err(|e| format!("failed to run adb devices: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        let serials = stdout
            .lines()
            .skip(1)
            .filter_map(|line| {
                let mut parts = line.split_whitespace();
                let serial = parts.next()?;
                let state = parts.next()?;
                if state == "device" {
                    Some(serial.to_string())
                } else {
                    None
                }
            })
            .collect();
        Ok(serials)
    }

    /// Starts `scrcpy-server` on the Android device over USB or Wireless ADB, forwards
    /// `localabstract:scrcpy` to a local TCP port, and bridges H.264/H.265 video frames
    /// to a local WebSocket (`ws://127.0.0.1:<ws_port>`) for WebCodecs `VideoDecoder`.
    pub async fn start_mirror(
        &self,
        app: &AppHandle,
        adb_serial: String,
        codec: VideoCodec,
    ) -> Result<MirrorSessionInfo, String> {
        let adb = Self::resolve_adb_binary(app);
        let server_path = Self::resolve_scrcpy_server(app);

        // 1. Push scrcpy-server if present on disk
        if server_path.exists() {
            let push = Command::new(&adb)
                .args([
                    "-s",
                    &adb_serial,
                    "push",
                    server_path.to_string_lossy().as_ref(),
                    "/data/local/tmp/scrcpy-server.jar",
                ])
                .output()
                .await
                .map_err(|e| format!("adb push scrcpy-server failed: {e}"))?;
            if !push.status.success() {
                return Err(String::from_utf8_lossy(&push.stderr).to_string());
            }
        }

        // 2. Forward local TCP port 27183 -> localabstract:scrcpy
        let scrcpy_port: u16 = 27183;
        let _ = Command::new(&adb)
            .args([
                "-s",
                &adb_serial,
                "forward",
                &format!("tcp:{scrcpy_port}"),
                "localabstract:scrcpy",
            ])
            .output()
            .await
            .map_err(|e| format!("adb forward failed: {e}"))?;

        let codec_flag = match codec {
            VideoCodec::H264 => "video_codec=h264",
            VideoCodec::H265 => "video_codec=h265",
        };

        // 3. Launch scrcpy-server on device
        let _server_child = Command::new(&adb)
            .args([
                "-s",
                &adb_serial,
                "shell",
                "CLASSPATH=/data/local/tmp/scrcpy-server.jar",
                "app_process",
                "/",
                "com.genymobile.scrcpy.Server",
                "2.7",
                "tunnel_forward=true",
                "audio=false",
                "control=true",
                codec_flag,
                "max_size=1280",
                "max_fps=60",
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("failed to launch scrcpy-server: {e}"))?;

        // 4. Bind local WebSocket bridge for WebCodecs VideoDecoder in the UI
        let ws_listener = TcpListener::bind("127.0.0.1:0")
            .await
            .map_err(|e| format!("failed to bind mirror ws bridge: {e}"))?;
        let ws_port = ws_listener
            .local_addr()
            .map_err(|e| format!("local_addr error: {e}"))?
            .port();

        let (frame_tx, _) = broadcast::channel::<Vec<u8>>(64);
        let (ctrl_tx, mut ctrl_rx) = tokio::sync::mpsc::channel::<Vec<u8>>(128);

        if let Ok(mut guard) = self.active_control_tx.lock() {
            *guard = Some(ctrl_tx);
        }
        if let Ok(mut guard) = self.active_adb_serial.lock() {
            *guard = Some(adb_serial.clone());
        }

        // Spawn scrcpy TCP reader -> broadcast WebCodecs frames
        let frame_tx_clone = frame_tx.clone();
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            if let Ok(mut video_stream) = TcpStream::connect(("127.0.0.1", scrcpy_port)).await {
                let mut hdr_buf = [0u8; ScrcpyFrameHeader::SIZE];
                while video_stream.read_exact(&mut hdr_buf).await.is_ok() {
                    if let Ok(hdr) = ScrcpyFrameHeader::parse(&hdr_buf) {
                        let mut payload = vec![0u8; hdr.payload_len];
                        if video_stream.read_exact(&mut payload).await.is_err() {
                            break;
                        }
                        // Prepend 12-byte header so WebCodecs client knows config/keyframe/pts
                        let mut packet = Vec::with_capacity(ScrcpyFrameHeader::SIZE + payload.len());
                        packet.extend_from_slice(&hdr_buf);
                        packet.extend_from_slice(&payload);
                        let _ = frame_tx_clone.send(packet);
                    }
                }
            }
        });

        // Spawn control TCP writer
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(300)).await;
            if let Ok(mut ctrl_stream) = TcpStream::connect(("127.0.0.1", scrcpy_port)).await {
                while let Some(bytes) = ctrl_rx.recv().await {
                    if ctrl_stream.write_all(&bytes).await.is_err() {
                        break;
                    }
                }
            }
        });

        // Spawn local WebSocket server for the UI canvas
        tokio::spawn(async move {
            while let Ok((tcp, _)) = ws_listener.accept().await {
                let mut rx = frame_tx.subscribe();
                tokio::spawn(async move {
                    if let Ok(mut ws) = accept_async(tcp).await {
                        while let Ok(frame) = rx.recv().await {
                            if ws.send(Message::Binary(frame.into())).await.is_err() {
                                break;
                            }
                        }
                    }
                });
            }
        });

        Ok(MirrorSessionInfo {
            ws_url: format!("ws://127.0.0.1:{ws_port}"),
            codec,
            adb_serial,
            scrcpy_port,
        })
    }

    /// Forwards mouse/touch/keyboard input from the WebCodecs canvas to the Android device.
    pub async fn send_input(&self, event: MirrorInputEvent) -> Result<(), String> {
        let tx = self
            .active_control_tx
            .lock()
            .map_err(|_| "control mutex poisoned".to_string())?
            .clone();

        if let Some(sender) = tx {
            let bytes = serialize_scrcpy_control(&event);
            sender
                .send(bytes)
                .await
                .map_err(|e| format!("failed to queue scrcpy control packet: {e}"))?;
        }
        Ok(())
    }
}
