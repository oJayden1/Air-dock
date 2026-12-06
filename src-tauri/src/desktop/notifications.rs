use air_dock_core::protocol::{NotificationPushPayload, NotificationReplyPayload};
use tauri::{AppHandle, Emitter};

/// Displays a native Windows Toast notification for a mirrored Android notification,
/// including an inline quick-reply input box when `notif.can_reply` is true.
/// When the user submits an inline reply, emits `airdock://notification-reply` so the
/// transport layer forwards `NotificationReplyPayload` back to the Android device.
pub fn show_windows_toast(app: &AppHandle, notif: &NotificationPushPayload) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        show_winrt_toast(app, notif)?;
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, notif);
        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[cfg(target_os = "windows")]
fn show_winrt_toast(app: &AppHandle, notif: &NotificationPushPayload) -> Result<(), String> {
    use std::time::{SystemTime, UNIX_EPOCH};
    use windows::core::{HSTRING, Interface};
    use windows::Data::Xml::Dom::XmlDocument;
    use windows::Foundation::{IPropertyValue, TypedEventHandler};
    use windows::UI::Notifications::{
        ToastActivatedEventArgs, ToastNotification, ToastNotificationManager,
    };

    let reply_block = if notif.can_reply {
        r#"<actions>
            <input id="replyText" type="text" placeHolderContent="Reply to message..." />
            <action content="Send" arguments="action=reply" activationType="foreground" hint-inputId="replyText" />
        </actions>"#
    } else {
        ""
    };

    let xml_str = format!(
        r#"<toast>
            <visual>
                <binding template="ToastGeneric">
                    <text>{app_name}: {title}</text>
                    <text>{body}</text>
                </binding>
            </visual>
            {reply_block}
        </toast>"#,
        app_name = escape_xml(&notif.app_name),
        title = escape_xml(&notif.title),
        body = escape_xml(&notif.body),
        reply_block = reply_block
    );

    let doc = XmlDocument::new().map_err(|e| format!("XmlDocument::new failed: {e}"))?;
    doc.LoadXml(&HSTRING::from(xml_str))
        .map_err(|e| format!("LoadXml failed: {e}"))?;

    let toast = ToastNotification::CreateToastNotification(&doc)
        .map_err(|e| format!("CreateToastNotification failed: {e}"))?;

    if notif.can_reply {
        let app_clone = app.clone();
        let notif_id = notif.id.clone();
        let target_device_id = notif.origin_device_id.clone();

        let handler = TypedEventHandler::<ToastNotification, windows::core::IInspectable>::new(
            move |_sender, args| {
                if let Some(insp) = args.as_ref() {
                    if let Ok(activated) = insp.cast::<ToastActivatedEventArgs>() {
                        if let Ok(inputs) = activated.UserInput() {
                            if let Ok(val) = inputs.Lookup(&HSTRING::from("replyText")) {
                                if let Ok(prop) = val.cast::<IPropertyValue>() {
                                    if let Ok(hstr) = prop.GetString() {
                                        let reply_text = hstr.to_string();
                                        if !reply_text.is_empty() {
                                            let now_ms = SystemTime::now()
                                                .duration_since(UNIX_EPOCH)
                                                .map(|d| d.as_millis() as u64)
                                                .unwrap_or(0);
                                            let payload = NotificationReplyPayload {
                                                notification_id: notif_id.clone(),
                                                target_device_id: target_device_id.clone(),
                                                reply_text,
                                                timestamp_ms: now_ms,
                                            };
                                            let _ = app_clone.emit("airdock://notification-reply", payload);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                Ok(())
            },
        );

        let _ = toast.Activated(&handler);
    }

    let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(
        "com.airdock.companion",
    ))
    .map_err(|e| format!("CreateToastNotifierWithId failed: {e}"))?;
    notifier
        .Show(&toast)
        .map_err(|e| format!("Toast Show failed: {e}"))?;

    Ok(())
}
