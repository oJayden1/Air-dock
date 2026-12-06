use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidBridgeStatus {
    pub available: bool,
    pub foreground_service_running: bool,
    pub notification_listener_enabled: bool,
    pub dnd_override_granted: bool,
    pub phone_state_granted: bool,
    pub post_notifications_granted: bool,
    pub accessibility_enabled: bool,
}

#[tauri::command]
fn get_android_bridge_status() -> AndroidBridgeStatus {
    #[cfg(target_os = "android")]
    {
        AndroidBridgeStatus {
            available: true,
            foreground_service_running: false,
            notification_listener_enabled: false,
            dnd_override_granted: false,
            phone_state_granted: false,
            post_notifications_granted: false,
            accessibility_enabled: false,
        }
    }
    #[cfg(not(target_os = "android"))]
    {
        AndroidBridgeStatus {
            available: false,
            foreground_service_running: false,
            notification_listener_enabled: false,
            dnd_override_granted: false,
            phone_state_granted: false,
            post_notifications_granted: false,
            accessibility_enabled: false,
        }
    }
}

#[tauri::command]
fn open_android_permission_settings(_permission: String) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn start_android_foreground_service() -> Result<bool, String> {
    Ok(cfg!(target_os = "android"))
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("android-bridge")
        .invoke_handler(tauri::generate_handler![
            get_android_bridge_status,
            open_android_permission_settings,
            start_android_foreground_service,
        ])
        .build()
}
