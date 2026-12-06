use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use air_dock_core::clipboard_guard::ClipboardLoopGuard;
use tauri::{AppHandle, Emitter};

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Clone)]
pub struct WindowsClipboardBridge {
    guard: Arc<Mutex<ClipboardLoopGuard>>,
}

impl Default for WindowsClipboardBridge {
    fn default() -> Self {
        Self::new()
    }
}

impl WindowsClipboardBridge {
    pub fn new() -> Self {
        Self {
            guard: Arc::new(Mutex::new(ClipboardLoopGuard::new(2_500))),
        }
    }

    /// Writes a remote peer's clipboard text to the native Windows clipboard
    /// while arming `ClipboardLoopGuard` so the watcher does not echo it back.
    pub fn write_remote_text(&self, text: &str) -> Result<(), String> {
        if let Ok(mut guard) = self.guard.lock() {
            guard.record_remote_write(text, now_ms());
        }

        #[cfg(target_os = "windows")]
        {
            write_win32_clipboard_text(text)?;
        }

        Ok(())
    }

    /// Starts a background clipboard watcher that emits `airdock://local-clipboard-changed`
    /// whenever the Windows user copies new text locally.
    pub fn start_watcher(&self, app: AppHandle) {
        let guard = Arc::clone(&self.guard);
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_millis(400));

            #[cfg(target_os = "windows")]
            if let Ok(Some(text)) = read_win32_clipboard_text() {
                let should_emit = guard
                    .lock()
                    .map(|mut g| g.should_broadcast_local_change(&text, now_ms()))
                    .unwrap_or(false);
                if should_emit {
                    let _ = app.emit("airdock://local-clipboard-changed", text);
                }
            }

            #[cfg(not(target_os = "windows"))]
            {
                let _ = (&guard, &app);
                std::thread::sleep(std::time::Duration::from_secs(60));
            }
        });
    }
}

#[cfg(target_os = "windows")]
fn read_win32_clipboard_text() -> Result<Option<String>, String> {
    use windows::Win32::Foundation::{HANDLE, HGLOBAL};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, IsClipboardFormatAvailable, OpenClipboard,
    };
    use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};

    const CF_UNICODETEXT: u32 = 13;

    unsafe {
        if IsClipboardFormatAvailable(CF_UNICODETEXT).is_err() {
            return Ok(None);
        }
        if OpenClipboard(None).is_err() {
            return Ok(None);
        }
        let result = (|| -> Result<Option<String>, String> {
            let handle: HANDLE = GetClipboardData(CF_UNICODETEXT)
                .map_err(|e| format!("GetClipboardData failed: {e}"))?;
            let hglobal = HGLOBAL(handle.0);
            let ptr = GlobalLock(hglobal) as *const u16;
            if ptr.is_null() {
                return Ok(None);
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);
            let _ = GlobalUnlock(hglobal);
            Ok(Some(text))
        })();
        let _ = CloseClipboard();
        result
    }
}

#[cfg(target_os = "windows")]
fn write_win32_clipboard_text(text: &str) -> Result<(), String> {
    use windows::Win32::Foundation::{HANDLE, HGLOBAL};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    const CF_UNICODETEXT: u32 = 13;

    let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
    let byte_len = wide.len() * std::mem::size_of::<u16>();

    unsafe {
        OpenClipboard(None).map_err(|e| format!("OpenClipboard failed: {e}"))?;
        let res = (|| -> Result<(), String> {
            EmptyClipboard().map_err(|e| format!("EmptyClipboard failed: {e}"))?;
            let hmem: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, byte_len)
                .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
            let ptr = GlobalLock(hmem) as *mut u16;
            if ptr.is_null() {
                return Err("GlobalLock returned null".into());
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr(), ptr, wide.len());
            let _ = GlobalUnlock(hmem);
            SetClipboardData(CF_UNICODETEXT, Some(HANDLE(hmem.0)))
                .map_err(|e| format!("SetClipboardData failed: {e}"))?;
            Ok(())
        })();
        let _ = CloseClipboard();
        res
    }
}
