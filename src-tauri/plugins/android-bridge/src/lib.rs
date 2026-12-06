use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.airdock.bridge";

#[cfg(target_os = "android")]
pub struct AndroidBridge<R: Runtime>(pub PluginHandle<R>);

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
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

pub async fn get_status<R: Runtime>(app: &AppHandle<R>) -> AndroidBridgeStatus {
    #[cfg(target_os = "android")]
    {
        if let Some(bridge) = app.try_state::<AndroidBridge<R>>() {
            if let Ok(status) = bridge
                .0
                .run_mobile_plugin_async::<AndroidBridgeStatus>("getServiceStatus", ())
                .await
            {
                return status;
            }
        }
        AndroidBridgeStatus {
            available: true,
            ..Default::default()
        }
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        AndroidBridgeStatus::default()
    }
}

pub async fn open_permission_settings<R: Runtime>(
    app: &AppHandle<R>,
    permission: String,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        if let Some(bridge) = app.try_state::<AndroidBridge<R>>() {
            bridge
                .0
                .run_mobile_plugin_async::<serde_json::Value>(
                    "openPermissionSettings",
                    serde_json::json!({ "permission": permission }),
                )
                .await
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, permission);
        Ok(())
    }
}

pub async fn start_foreground_service<R: Runtime>(app: &AppHandle<R>) -> Result<bool, String> {
    #[cfg(target_os = "android")]
    {
        if let Some(bridge) = app.try_state::<AndroidBridge<R>>() {
            let res = bridge
                .0
                .run_mobile_plugin_async::<serde_json::Value>("startForegroundService", ())
                .await
                .map_err(|e| e.to_string())?;
            return Ok(res
                .get("running")
                .and_then(|v| v.as_bool())
                .unwrap_or(true));
        }
        Ok(false)
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(false)
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("android-bridge")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "AirDockBridgePlugin")?;
                app.manage(AndroidBridge(handle));
            }
            let _ = (app, api);
            Ok(())
        })
        .build()
}
