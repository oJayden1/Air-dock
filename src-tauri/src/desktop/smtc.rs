use air_dock_core::protocol::{CallPhase, MediaAction};

/// Handles Windows System Media Transport Controls (SMTC):
/// - Auto-pauses active Windows media playback when an Android phone call starts ringing.
/// - Dispatches play/pause/next/prev commands to the current Windows media session.
pub fn handle_call_state(phase: &CallPhase) -> Result<bool, String> {
    if *phase == CallPhase::Ringing {
        return pause_active_windows_media();
    }
    Ok(false)
}

pub fn pause_active_windows_media() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        return control_windows_smtc(MediaAction::PlayPause, true);
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

pub fn dispatch_windows_media_action(action: MediaAction) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        return control_windows_smtc(action, false);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = action;
        Ok(false)
    }
}

#[cfg(target_os = "windows")]
fn control_windows_smtc(action: MediaAction, pause_only: bool) -> Result<bool, String> {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };

    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|e| format!("SMTC RequestAsync failed: {e}"))?
        .get()
        .map_err(|e| format!("SMTC get manager failed: {e}"))?;

    let Some(session) = manager.GetCurrentSession().ok() else {
        return Ok(false);
    };

    if pause_only {
        if let Ok(info) = session.GetPlaybackInfo() {
            if info.PlaybackStatus()
                == Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            {
                let _ = session
                    .TryPauseAsync()
                    .map_err(|e| format!("TryPauseAsync failed: {e}"))?;
                return Ok(true);
            }
        }
        return Ok(false);
    }

    match action {
        MediaAction::PlayPause => {
            let _ = session.TryTogglePlayPauseAsync();
        }
        MediaAction::Next => {
            let _ = session.TrySkipNextAsync();
        }
        MediaAction::Prev => {
            let _ = session.TrySkipPreviousAsync();
        }
        MediaAction::VolumeUp | MediaAction::VolumeDown => {
            // System volume adjustment handled via endpoint volume mixer if needed
        }
    }

    Ok(true)
}
