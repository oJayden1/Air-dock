# Air-dock

100% offline, local-network-only device companion for **Windows** and **Android** built with **Tauri v2 + React + TypeScript + Rust**. Zero internet dependency, zero cloud relays, zero external STUN/TURN servers, and zero ADB / Developer Options required.

---

## Download Native Builds (GitHub Actions)

1. Open the **Actions** tab in this GitHub repository and select the latest **Build Air-dock (Windows & Android)** workflow run.
2. Under **Artifacts**:
   - **`air-dock-windows`**: Download and unzip to get the Windows `.exe` (NSIS) and `.msi` installers.
   - **`air-dock-android`**: Download and unzip to get the Android `.apk`. Transfer it to your Android device and allow **Install unknown apps** when prompted.

---

## Pairing Devices Over Local Wi-Fi / Hotspot

1. Connect both your Windows PC and Android phone to the **same local Wi-Fi network** (or connect your PC to your phone's **mobile hotspot**).
2. Open **Air-dock** on both devices. On Android, complete the in-app **Permissions Onboarding** checklist (Background Sync Service, Notification Listener, Remote Control Accessibility, DND Override, Incoming Call Detection).
3. In the **Nearby Unpaired** section of the sidebar (`_localconnect._tcp.local`), click **Pair** next to your peer device — or use **Connect by IP** with the device's local IP shown at the top of the sidebar if your router blocks multicast mDNS.
4. Enter the **6-digit PIN** displayed on the receiving device to complete the self-signed TLS handshake.

---

## App-to-App Screen Mirroring & Remote Control (Android → Windows)

1. On Android, make sure **Remote Control (Accessibility)** is enabled in the **Permissions Onboarding** checklist (no USB cable, no Developer Options, and no ADB needed).
2. In **Air-dock** on Windows, select your paired Android device and click **Start Mirror** in the **Screen Mirror Stage**.
3. Tap **Start now** on Android's screen capture prompt (`MediaProjection`). Your Android screen streams directly over the paired LAN WebSocket to the low-latency WebCodecs canvas with mouse/touch, keyboard, and **Back / Home / Recents** controls.
