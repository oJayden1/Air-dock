package com.airdock.bridge

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.provider.Settings
import android.telephony.PhoneStateListener
import android.telephony.TelephonyManager
import android.webkit.WebView
import androidx.activity.result.ActivityResult
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.Invoke

@TauriPlugin
class AirDockBridgePlugin(private val activity: Activity) : Plugin(activity) {

    private var lastClipboardText: String? = null
    private var monitorsRegistered = false

    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent == null) return
            val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                status == BatteryManager.BATTERY_STATUS_FULL
            if (level >= 0 && scale > 0) {
                val pct = (level * 100) / scale
                val payload = JSObject().apply {
                    put("level", pct)
                    put("isCharging", isCharging)
                    put("updatedAtMs", System.currentTimeMillis())
                }
                trigger("batteryUpdated", payload)
            }
        }
    }

    override fun load(webView: WebView) {
        super.load(webView)
        activeInstance = this
        NotificationChannels.registerAll(activity.applicationContext)
        if (!monitorsRegistered) {
            monitorsRegistered = true
            registerSystemMonitors()
        }
    }

    private fun registerSystemMonitors() {
        // Battery telemetry monitor
        try {
            activity.registerReceiver(batteryReceiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        } catch (_: Exception) {
        }

        // Clipboard monitor
        try {
            val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            cm?.addPrimaryClipChangedListener {
                val clip = cm.primaryClip
                val text = clip?.getItemAt(0)?.coerceToText(activity)?.toString()
                if (!text.isNullOrEmpty() && text != lastClipboardText) {
                    lastClipboardText = text
                    val payload = JSObject().apply {
                        put("text", text)
                        put("timestampMs", System.currentTimeMillis())
                    }
                    trigger("clipboardChanged", payload)
                }
            }
        } catch (_: Exception) {
        }

        // Incoming phone call monitor (for Windows SMTC auto-pause)
        try {
            val tm = activity.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            @Suppress("DEPRECATION")
            tm?.listen(object : PhoneStateListener() {
                @Deprecated("Deprecated in Java")
                override fun onCallStateChanged(state: Int, phoneNumber: String?) {
                    val phase = when (state) {
                        TelephonyManager.CALL_STATE_RINGING -> "ringing"
                        TelephonyManager.CALL_STATE_OFFHOOK -> "active"
                        else -> "ended"
                    }
                    val payload = JSObject().apply {
                        put("phase", phase)
                        put("callerNumber", phoneNumber ?: "")
                        put("timestampMs", System.currentTimeMillis())
                    }
                    trigger("callStateChanged", payload)
                }
            }, PhoneStateListener.LISTEN_CALL_STATE)
        } catch (_: Exception) {
        }
    }

    @Command
    fun startForegroundService(invoke: Invoke) {
        val intent = Intent(activity, AirDockForegroundService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            activity.startForegroundService(intent)
        } else {
            activity.startService(intent)
        }
        val res = JSObject().apply { put("running", true) }
        invoke.resolve(res)
    }

    @Command
    fun stopForegroundService(invoke: Invoke) {
        val intent = Intent(activity, AirDockForegroundService::class.java).apply {
            action = AirDockForegroundService.ACTION_STOP
        }
        activity.startService(intent)
        val res = JSObject().apply { put("running", false) }
        invoke.resolve(res)
    }

    @Command
    fun getServiceStatus(invoke: Invoke) {
        val nm = activity.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        val dndGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            nm?.isNotificationPolicyAccessGranted == true
        } else {
            true
        }
        val notifListenerEnabled = isNotificationListenerEnabled()
        val phoneGranted = ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.READ_PHONE_STATE
        ) == PackageManager.PERMISSION_GRANTED
        val postNotifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }

        val result = JSObject().apply {
            put("available", true)
            put("foregroundServiceRunning", isForegroundRunning)
            put("notificationListenerEnabled", notifListenerEnabled)
            put("dndOverrideGranted", dndGranted)
            put("phoneStateGranted", phoneGranted)
            put("postNotificationsGranted", postNotifGranted)
            put("accessibilityEnabled", AirDockAccessibilityService.instance != null)
        }
        invoke.resolve(result)
    }

    @Command
    fun openPermissionSettings(invoke: Invoke) {
        val target = invoke.getArgs().getString("permission", "")
        when (target) {
            "notification_listener" -> {
                activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            }
            "accessibility" -> {
                activity.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
            "dnd_policy" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
                }
            }
            "phone_state" -> {
                ActivityCompat.requestPermissions(
                    activity,
                    arrayOf(Manifest.permission.READ_PHONE_STATE),
                    1001
                )
            }
            "post_notifications" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val granted = ContextCompat.checkSelfPermission(
                        activity,
                        Manifest.permission.POST_NOTIFICATIONS
                    ) == PackageManager.PERMISSION_GRANTED
                    if (!granted) {
                        val prefs = activity.getSharedPreferences("airdock_perms", Context.MODE_PRIVATE)
                        val previouslyAsked = prefs.getBoolean("asked_post_notifications", false)
                        val shouldShowRationale = ActivityCompat.shouldShowRequestPermissionRationale(
                            activity,
                            Manifest.permission.POST_NOTIFICATIONS
                        )
                        if (previouslyAsked && !shouldShowRationale) {
                            val settingsIntent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                                putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                            }
                            activity.startActivity(settingsIntent)
                        } else {
                            prefs.edit().putBoolean("asked_post_notifications", true).apply()
                            ActivityCompat.requestPermissions(
                                activity,
                                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                                1002
                            )
                        }
                    }
                }
            }
            "media_storage" -> {
                val perms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    arrayOf(
                        Manifest.permission.READ_MEDIA_IMAGES,
                        Manifest.permission.READ_MEDIA_VIDEO
                    )
                } else {
                    arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
                }
                ActivityCompat.requestPermissions(activity, perms, 1003)
            }
        }
        invoke.resolve()
    }

    @Command
    fun triggerLocalRing(invoke: Invoke) {
        val active = invoke.getArgs().getBoolean("active", true)
        if (active) {
            FindMyPhoneActivity.startAlarmAndOpenScreen(activity)
        } else {
            FindMyPhoneActivity.stopAlarm(activity)
        }
        val result = JSObject().apply { put("ringing", active) }
        invoke.resolve(result)
    }

    @Command
    fun replyNotification(invoke: Invoke) {
        val notifId = invoke.getArgs().getString("notificationId", "")
        val replyText = invoke.getArgs().getString("replyText", "")
        val ok = AirDockNotificationListener.executeQuickReply(notifId, replyText)
        val result = JSObject().apply { put("sent", ok) }
        invoke.resolve(result)
    }

    @Command
    fun writeClipboard(invoke: Invoke) {
        val text = invoke.getArgs().getString("text", "")
        lastClipboardText = text
        val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText("Air-dock", text))
        invoke.resolve()
    }

    @Command
    fun openUrl(invoke: Invoke) {
        val rawUrl = invoke.getArgs().getString("url", "").trim()
        if (!(rawUrl.startsWith("http://") || rawUrl.startsWith("https://"))) {
            invoke.reject("Only http:// and https:// URLs are allowed")
            return
        }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(rawUrl)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(intent)
        invoke.resolve()
    }

    @Command
    fun requestScreenStream(invoke: Invoke) {
        val mpm = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        startActivityForResult(invoke, mpm.createScreenCaptureIntent(), "onScreenCaptureResult")
    }

    @ActivityCallback
    fun onScreenCaptureResult(invoke: Invoke, result: ActivityResult) {
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val svcIntent = Intent(activity, ScreenStreamService::class.java).apply {
                putExtra(ScreenStreamService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(ScreenStreamService.EXTRA_RESULT_DATA, result.data)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                activity.startForegroundService(svcIntent)
            } else {
                activity.startService(svcIntent)
            }
            invoke.resolve(JSObject().apply { put("streaming", true) })
        } else {
            invoke.reject("Screen capture permission denied")
        }
    }

    @Command
    fun stopScreenStream(invoke: Invoke) {
        val svcIntent = Intent(activity, ScreenStreamService::class.java).apply {
            action = ScreenStreamService.ACTION_STOP
        }
        activity.startService(svcIntent)
        invoke.resolve(JSObject().apply { put("streaming", false) })
    }

    @Command
    fun performMirrorInput(invoke: Invoke) {
        val svc = AirDockAccessibilityService.instance
        if (svc == null) {
            invoke.reject("Accessibility service not enabled")
            return
        }
        val args = invoke.getArgs()
        val kind = args.getString("kind", "")
        when (kind) {
            "touch" -> {
                val action = args.getInteger("action", 0)
                val x = args.getDouble("x", 0.5).toFloat()
                val y = args.getDouble("y", 0.5).toFloat()
                svc.handleTouch(action, x, y)
            }
            "system_action" -> {
                val name = args.getString("action", "")
                svc.handleSystemAction(name)
            }
        }
        invoke.resolve()
    }

    fun emitScreenFrame(packet: ByteArray) {
        val b64 = android.util.Base64.encodeToString(packet, android.util.Base64.NO_WRAP)
        val payload = JSObject().apply { put("frameBase64", b64) }
        trigger("screenFrame", payload)
    }

    fun emitMirroredNotification(
        id: String,
        appName: String,
        title: String,
        body: String,
        timestampMs: Long,
        canReply: Boolean
    ) {
        val payload = JSObject().apply {
            put("id", id)
            put("appName", appName)
            put("title", title)
            put("body", body)
            put("timestampMs", timestampMs)
            put("dismissible", true)
            put("canReply", canReply)
        }
        trigger("notificationPosted", payload)
    }

    fun emitNotificationDismissed(id: String) {
        val payload = JSObject().apply { put("id", id) }
        trigger("notificationDismissed", payload)
    }

    fun emitSharedFiles(files: List<Triple<String, String, Pair<Long, String>>>) {
        val arr = JSArray()
        for ((uri, name, meta) in files) {
            val item = JSObject().apply {
                put("uri", uri)
                put("fileName", name)
                put("fileSize", meta.first)
                put("mimeType", meta.second)
            }
            arr.put(item)
        }
        val payload = JSObject().apply { put("files", arr) }
        trigger("quickShareReceived", payload)
    }

    private fun isNotificationListenerEnabled(): Boolean {
        val flat = Settings.Secure.getString(
            activity.contentResolver,
            "enabled_notification_listeners"
        ) ?: return false
        return flat.contains(activity.packageName)
    }

    companion object {
        @Volatile
        var activeInstance: AirDockBridgePlugin? = null

        @Volatile
        var isForegroundRunning: Boolean = false
    }
}
