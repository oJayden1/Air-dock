use serde::{Deserialize, Serialize};

pub const MDNS_SERVICE_TYPE: &str = "_localconnect._tcp.local.";
pub const DEFAULT_FILE_CHUNK_SIZE: usize = 64 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DevicePlatform {
    Windows,
    Android,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TransportKind {
    Wifi,
    Usb,
    Hotspot,
    Loopback,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Capability {
    Clipboard,
    Notifications,
    Ring,
    Battery,
    UrlOpen,
    Media,
    FileTransfer,
    ScreenMirror,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryAnnouncePayload {
    pub device_id: String,
    pub name: String,
    pub platform: DevicePlatform,
    pub host: String,
    pub port: u16,
    pub transport: TransportKind,
    pub cert_fingerprint: String,
    pub capabilities: Vec<Capability>,
    pub protocol_version: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairRequestPayload {
    pub from_device_id: String,
    pub from_name: String,
    pub from_platform: DevicePlatform,
    pub cert_fingerprint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairChallengePayload {
    pub session_id: String,
    pub target_device_id: String,
    pub pin_hint_length: u8,
    pub expires_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairVerifyPayload {
    pub session_id: String,
    pub from_device_id: String,
    pub pin: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairResultPayload {
    pub session_id: String,
    pub device_id: String,
    pub accepted: bool,
    pub reason: Option<String>,
    pub paired_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardSyncPayload {
    pub id: String,
    pub origin_device_id: String,
    pub origin_device_name: String,
    pub content_type: String,
    pub text: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationPushPayload {
    pub id: String,
    pub origin_device_id: String,
    pub app_name: String,
    pub title: String,
    pub body: String,
    pub timestamp_ms: u64,
    pub dismissible: bool,
    #[serde(default)]
    pub can_reply: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationDismissPayload {
    pub id: String,
    pub origin_device_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationReplyPayload {
    pub notification_id: String,
    pub target_device_id: String,
    pub reply_text: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CallPhase {
    Ringing,
    Active,
    Ended,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CallStatePayload {
    pub device_id: String,
    pub caller_name: String,
    pub caller_number: Option<String>,
    pub phase: CallPhase,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RingAlertPayload {
    pub target_device_id: String,
    pub active: bool,
    pub duration_ms: u64,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryTelemetryPayload {
    pub device_id: String,
    pub level: u8,
    pub is_charging: bool,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UrlOpenPayload {
    pub id: String,
    pub origin_device_id: String,
    pub url: String,
    pub open_in_background: bool,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaAction {
    PlayPause,
    Next,
    Prev,
    VolumeUp,
    VolumeDown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaControlPayload {
    pub target_device_id: String,
    pub action: MediaAction,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStatePayload {
    pub device_id: String,
    pub title: String,
    pub artist: String,
    pub is_playing: bool,
    pub volume_percent: u8,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileOfferPayload {
    pub transfer_id: String,
    pub from_device_id: String,
    pub to_device_id: String,
    pub file_name: String,
    pub file_size: u64,
    pub mime_type: String,
    pub chunk_size: usize,
    pub total_chunks: u32,
    pub sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAcceptPayload {
    pub transfer_id: String,
    pub accepted: bool,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChunkMetaPayload {
    pub transfer_id: String,
    pub chunk_index: u32,
    pub total_chunks: u32,
    pub bytes_in_chunk: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileCompletePayload {
    pub transfer_id: String,
    pub sha256: String,
    pub verified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload", rename_all = "snake_case")]
pub enum ProtocolMessage {
    DiscoveryAnnounce(DiscoveryAnnouncePayload),
    PairRequest(PairRequestPayload),
    PairChallenge(PairChallengePayload),
    PairVerify(PairVerifyPayload),
    PairResult(PairResultPayload),
    ClipboardSync(ClipboardSyncPayload),
    NotificationPush(NotificationPushPayload),
    NotificationDismiss(NotificationDismissPayload),
    NotificationReply(NotificationReplyPayload),
    CallState(CallStatePayload),
    RingAlert(RingAlertPayload),
    BatteryTelemetry(BatteryTelemetryPayload),
    UrlOpen(UrlOpenPayload),
    MediaControl(MediaControlPayload),
    MediaState(MediaStatePayload),
    FileOffer(FileOfferPayload),
    FileAccept(FileAcceptPayload),
    FileChunkMeta(FileChunkMetaPayload),
    FileComplete(FileCompletePayload),
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_clipboard_sync() {
        let msg = ProtocolMessage::ClipboardSync(ClipboardSyncPayload {
            id: "clip-1".into(),
            origin_device_id: "dev-1".into(),
            origin_device_name: "Pixel 9".into(),
            content_type: "text/plain".into(),
            text: "hello local network".into(),
            timestamp_ms: 1_700_000_000_000,
        });
        let json = serde_json::to_string(&msg).expect("serialize");
        assert!(json.contains("\"type\":\"clipboard_sync\""));
        let decoded: ProtocolMessage = serde_json::from_str(&json).expect("deserialize");
        match decoded {
            ProtocolMessage::ClipboardSync(p) => assert_eq!(p.text, "hello local network"),
            _ => panic!("unexpected variant"),
        }
    }

    #[test]
    fn roundtrip_notification_reply_and_call_state() {
        let reply = ProtocolMessage::NotificationReply(NotificationReplyPayload {
            notification_id: "notif-42".into(),
            target_device_id: "pixel-9".into(),
            reply_text: "On my way!".into(),
            timestamp_ms: 1_700_000_001_000,
        });
        let json = serde_json::to_string(&reply).expect("serialize reply");
        assert!(json.contains("\"type\":\"notification_reply\""));
        let decoded: ProtocolMessage = serde_json::from_str(&json).expect("deserialize reply");
        assert!(matches!(decoded, ProtocolMessage::NotificationReply(_)));

        let call = ProtocolMessage::CallState(CallStatePayload {
            device_id: "pixel-9".into(),
            caller_name: "Alex Rivera".into(),
            caller_number: Some("+15550199".into()),
            phase: CallPhase::Ringing,
            timestamp_ms: 1_700_000_002_000,
        });
        let call_json = serde_json::to_string(&call).expect("serialize call");
        assert!(call_json.contains("\"phase\":\"ringing\""));
    }
}
