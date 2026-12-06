# Air-dock

100% offline, local-network-only device companion for **Windows** and **Android** built with **Tauri v2 + React + TypeScript + Rust**. Zero internet dependency, zero cloud relays, and zero external STUN/TURN servers.

---

## Download Native Builds (GitHub Actions)

1. Open the **Actions** tab in this GitHub repository and select the latest **Build Air-dock (Windows & Android)** workflow run.
2. Under **Artifacts**:
   - **`air-dock-windows`**: Download and unzip to get the Windows `.exe` (NSIS) and `.msi` installers (includes bundled `adb.exe` and `scrcpy-server`).
   - **`air-dock-android`**: Download and unzip to get the Android `.apk`. Transfer it to your Android device and allow **Install unknown apps** when prompted.

---

## Pairing Devices Over Local Wi-Fi / Hotspot

1. Connect both your Windows PC and Android phone to the **same local Wi-Fi network** (or connect your PC to your phone's **mobile hotspot**).
2. Open **Air-dock** on both devices. On Android, complete the in-app **Permissions Onboarding** checklist (Background Sync Service, Notification Listener, DND Override, Incoming Call Detection).
3. In the **Nearby Unpaired** section of the sidebar (`_localconnect._tcp.local`), click **Pair** next to your peer device.
4. Enter the **6-digit PIN** displayed on the receiving device to complete the self-signed TLS handshake.

---

## Enabling Wireless Debugging on Android (for Windows Screen Mirroring)

1. On Android, open **Settings → About phone** and tap **Build number** 7 times to enable **Developer options**.
2. Open **Settings → System → Developer options** and enable **Wireless debugging** (or **USB debugging** if connecting via USB-C cable).
3. Tap **Wireless debugging → Pair device with pairing code** to view your phone's **IP:Port** and **6-digit pairing code**.
4. In Air-dock on Windows, enter the **IP:Port** and **Pair code** in the **Screen Mirror Stage** bar and click **ADB Pair**, then click **ADB Connect** with the main Wireless Debugging port and press **Start Mirror**.
