use serde::{Deserialize, Serialize};

/// Scrcpy-compatible video codec identifier.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VideoCodec {
    H264,
    H265,
}

/// 12-byte scrcpy v2+ video frame header:
/// - bytes 0..8: `pts_and_flags` (big-endian u64; bit 63 = config packet, bit 62 = keyframe)
/// - bytes 8..12: `packet_size` (big-endian u32)
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ScrcpyFrameHeader {
    pub is_config: bool,
    pub is_keyframe: bool,
    pub pts_us: u64,
    pub payload_len: usize,
}

const FLAG_CONFIG: u64 = 1 << 63;
const FLAG_KEYFRAME: u64 = 1 << 62;
const PTS_MASK: u64 = !(FLAG_CONFIG | FLAG_KEYFRAME);

impl ScrcpyFrameHeader {
    pub const SIZE: usize = 12;

    pub fn parse(buf: &[u8]) -> Result<Self, String> {
        if buf.len() < Self::SIZE {
            return Err(format!(
                "scrcpy frame header too short: {} < {}",
                buf.len(),
                Self::SIZE
            ));
        }
        let pts_and_flags = u64::from_be_bytes(buf[0..8].try_into().unwrap());
        let packet_size = u32::from_be_bytes(buf[8..12].try_into().unwrap()) as usize;

        Ok(Self {
            is_config: (pts_and_flags & FLAG_CONFIG) != 0,
            is_keyframe: (pts_and_flags & FLAG_KEYFRAME) != 0,
            pts_us: pts_and_flags & PTS_MASK,
            payload_len: packet_size,
        })
    }

    pub fn encode(&self) -> [u8; Self::SIZE] {
        let mut pts_and_flags = self.pts_us & PTS_MASK;
        if self.is_config {
            pts_and_flags |= FLAG_CONFIG;
        }
        if self.is_keyframe {
            pts_and_flags |= FLAG_KEYFRAME;
        }
        let mut out = [0u8; Self::SIZE];
        out[0..8].copy_from_slice(&pts_and_flags.to_be_bytes());
        out[8..12].copy_from_slice(&(self.payload_len as u32).to_be_bytes());
        out
    }
}

/// Input event forwarded from the Windows WebCodecs canvas to the Android scrcpy control socket.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum MirrorInputEvent {
    Touch {
        /// 0 = down, 1 = up, 2 = move
        action: u8,
        /// Normalized 0.0..=1.0 X coordinate
        x: f32,
        /// Normalized 0.0..=1.0 Y coordinate
        y: f32,
        screen_width: u16,
        screen_height: u16,
    },
    Key {
        /// 0 = down, 1 = up
        action: u8,
        /// Android KeyEvent keycode
        keycode: u32,
        metastate: u32,
    },
    Text {
        text: String,
    },
    SystemAction {
        /// "back" | "home" | "recents"
        action: String,
    },
}

/// Serializes a `MirrorInputEvent` into scrcpy control protocol binary bytes.
pub fn serialize_scrcpy_control(event: &MirrorInputEvent) -> Vec<u8> {
    match event {
        MirrorInputEvent::Touch {
            action,
            x,
            y,
            screen_width,
            screen_height,
        } => {
            // scrcpy INJECT_TOUCH_EVENT (type = 2): 32 bytes
            let mut buf = Vec::with_capacity(32);
            buf.push(2u8); // type: INJECT_TOUCH_EVENT
            buf.push(*action);
            buf.extend_from_slice(&(-1i64).to_be_bytes()); // pointer_id: mouse (-1)
            let px = ((*x).clamp(0.0, 1.0) * (*screen_width as f32)) as i32;
            let py = ((*y).clamp(0.0, 1.0) * (*screen_height as f32)) as i32;
            buf.extend_from_slice(&px.to_be_bytes());
            buf.extend_from_slice(&py.to_be_bytes());
            buf.extend_from_slice(&screen_width.to_be_bytes());
            buf.extend_from_slice(&screen_height.to_be_bytes());
            let pressure: u16 = if *action == 1 { 0 } else { 0xFFFF };
            buf.extend_from_slice(&pressure.to_be_bytes());
            buf.extend_from_slice(&1u32.to_be_bytes()); // action_button: PRIMARY
            buf.extend_from_slice(&1u32.to_be_bytes()); // buttons: PRIMARY
            buf
        }
        MirrorInputEvent::Key {
            action,
            keycode,
            metastate,
        } => {
            // scrcpy INJECT_KEYCODE (type = 0): 14 bytes
            let mut buf = Vec::with_capacity(14);
            buf.push(0u8); // type: INJECT_KEYCODE
            buf.push(*action);
            buf.extend_from_slice(&keycode.to_be_bytes());
            buf.extend_from_slice(&0u32.to_be_bytes()); // repeat
            buf.extend_from_slice(&metastate.to_be_bytes());
            buf
        }
        MirrorInputEvent::Text { text } => {
            // scrcpy INJECT_TEXT (type = 1): 1 + 4 + len
            let bytes = text.as_bytes();
            let mut buf = Vec::with_capacity(5 + bytes.len());
            buf.push(1u8);
            buf.extend_from_slice(&(bytes.len() as u32).to_be_bytes());
            buf.extend_from_slice(bytes);
            buf
        }
        MirrorInputEvent::SystemAction { action } => {
            let keycode: u32 = match action.as_str() {
                "back" => 4,    // KEYCODE_BACK
                "home" => 3,    // KEYCODE_HOME
                "recents" => 187, // KEYCODE_APP_SWITCH
                _ => 0,
            };
            let mut buf = Vec::with_capacity(14);
            buf.push(0u8);
            buf.push(0u8);
            buf.extend_from_slice(&keycode.to_be_bytes());
            buf.extend_from_slice(&0u32.to_be_bytes());
            buf.extend_from_slice(&0u32.to_be_bytes());
            buf
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_scrcpy_frame_header() {
        let hdr = ScrcpyFrameHeader {
            is_config: false,
            is_keyframe: true,
            pts_us: 123_456,
            payload_len: 4096,
        };
        let encoded = hdr.encode();
        let decoded = ScrcpyFrameHeader::parse(&encoded).expect("parse");
        assert_eq!(decoded, hdr);
    }

    #[test]
    fn serializes_touch_and_key_control_packets() {
        let touch = serialize_scrcpy_control(&MirrorInputEvent::Touch {
            action: 0,
            x: 0.5,
            y: 0.25,
            screen_width: 1080,
            screen_height: 2400,
        });
        assert_eq!(touch.len(), 32);
        assert_eq!(touch[0], 2);

        let key = serialize_scrcpy_control(&MirrorInputEvent::Key {
            action: 0,
            keycode: 66, // KEYCODE_ENTER
            metastate: 0,
        });
        assert_eq!(key.len(), 14);
        assert_eq!(key[0], 0);
    }
}
