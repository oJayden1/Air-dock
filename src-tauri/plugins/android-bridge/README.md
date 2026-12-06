# `android-bridge` (Tauri v2 Mobile Plugin Placeholder)

This crate and Kotlin package serve as the Tauri v2 mobile plugin bridge for Android-specific OS integrations:

- `NotificationListenerService` — capture and dismiss notifications locally
- `ClipboardManager` — local clipboard sync without cloud services
- `MediaSessionManager` — now-playing metadata and transport controls
- `BatteryManager` — live battery percentage and charging state telemetry
- `ForegroundService` — keep the local `_localconnect._tcp.local` WebSocket/mDNS peer alive over Wi-Fi, hotspot, or USB
