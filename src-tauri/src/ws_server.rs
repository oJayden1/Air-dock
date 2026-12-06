use futures_util::{SinkExt, StreamExt};
use tokio::net::TcpListener;
use tokio_tungstenite::accept_async;

/// Starts a local-only WebSocket server bound to `0.0.0.0:port` for direct
/// Wi-Fi, hotspot, or USB-tethered peer connections (zero STUN/TURN or cloud relay).
pub async fn run_local_ws_server(port: u16) -> Result<(), String> {
    let addr = format!("0.0.0.0:{port}");
    let listener = TcpListener::bind(&addr)
        .await
        .map_err(|e| format!("failed to bind local ws server on {addr}: {e}"))?;

    loop {
        let (stream, _peer_addr) = listener
            .accept()
            .await
            .map_err(|e| format!("ws accept error: {e}"))?;

        tokio::spawn(async move {
            if let Ok(mut ws_stream) = accept_async(stream).await {
                while let Some(Ok(msg)) = ws_stream.next().await {
                    if msg.is_text() || msg.is_binary() {
                        // Echo / dispatch hook for Milestone 2 live peer routing
                        let _ = ws_stream.send(msg).await;
                    }
                }
            }
        });
    }
}
