use sha2::{Digest, Sha256};

/// Prevents universal clipboard echo loops between Windows and Android.
///
/// When an incoming clipboard item from a peer is written to the local OS clipboard,
/// we record its SHA-256 hash and timestamp. When the OS clipboard watcher next fires,
/// if the observed content matches the suppressed hash within `cooldown_ms` (or matches
/// the most recently broadcast local content), it is ignored instead of re-broadcasting.
#[derive(Debug, Clone)]
pub struct ClipboardLoopGuard {
    suppressed_remote_hash: Option<[u8; 32]>,
    suppressed_until_ms: u64,
    last_local_hash: Option<[u8; 32]>,
    cooldown_ms: u64,
}

impl ClipboardLoopGuard {
    pub fn new(cooldown_ms: u64) -> Self {
        Self {
            suppressed_remote_hash: None,
            suppressed_until_ms: 0,
            last_local_hash: None,
            cooldown_ms,
        }
    }

    pub fn hash_text(text: &str) -> [u8; 32] {
        let mut hasher = Sha256::new();
        hasher.update(text.as_bytes());
        hasher.finalize().into()
    }

    /// Call immediately before writing a peer's clipboard text to the local OS clipboard.
    pub fn record_remote_write(&mut self, text: &str, now_ms: u64) {
        let hash = Self::hash_text(text);
        self.suppressed_remote_hash = Some(hash);
        self.suppressed_until_ms = now_ms.saturating_add(self.cooldown_ms);
        self.last_local_hash = Some(hash);
    }

    /// Call when the OS clipboard watcher observes new local clipboard text.
    /// Returns `true` if the text should be broadcast to paired peers, or `false` if suppressed.
    pub fn should_broadcast_local_change(&mut self, text: &str, now_ms: u64) -> bool {
        if text.is_empty() {
            return false;
        }
        let hash = Self::hash_text(text);

        if let Some(suppressed) = self.suppressed_remote_hash {
            if suppressed == hash && now_ms <= self.suppressed_until_ms {
                return false;
            }
        }

        if self.last_local_hash == Some(hash) {
            return false;
        }

        self.last_local_hash = Some(hash);
        self.suppressed_remote_hash = None;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suppresses_remote_echo_within_cooldown() {
        let mut guard = ClipboardLoopGuard::new(2_000);
        guard.record_remote_write("from-android", 1_000);

        // Watcher fires 50ms later for the same text -> must suppress
        assert!(!guard.should_broadcast_local_change("from-android", 1_050));
        // Duplicate OS watcher event -> still suppressed
        assert!(!guard.should_broadcast_local_change("from-android", 2_500));
    }

    #[test]
    fn allows_genuine_new_local_copy_and_dedups_repeats() {
        let mut guard = ClipboardLoopGuard::new(2_000);
        guard.record_remote_write("from-android", 1_000);

        // User copies something new on Windows -> must broadcast
        assert!(guard.should_broadcast_local_change("copied-on-windows", 1_100));
        // Same local text polled again -> suppressed as duplicate
        assert!(!guard.should_broadcast_local_change("copied-on-windows", 1_200));
        // Empty clipboard -> ignored
        assert!(!guard.should_broadcast_local_change("", 1_300));
    }
}
