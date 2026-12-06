package com.airdock.bridge

import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Full-screen "Found It" dismiss activity triggered by Windows or another paired Android
 * device. Temporarily overrides silent/vibrate/DND alarm volume and loops an alarm tone.
 */
class FindMyPhoneActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )
        }

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(0xFF020617.toInt())
            setPadding(48, 48, 48, 48)
        }

        val title = TextView(this).apply {
            text = "Air-dock Find My Phone"
            textSize = 24f
            setTextColor(0xFFF1F5F9.toInt())
            gravity = Gravity.CENTER
        }

        val subtitle = TextView(this).apply {
            text = "Ring alert triggered from paired local device"
            textSize = 14f
            setTextColor(0xFF94A3B8.toInt())
            gravity = Gravity.CENTER
            setPadding(0, 16, 0, 48)
        }

        val dismissBtn = Button(this).apply {
            text = "Found It — Stop Ringing"
            textSize = 16f
            setOnClickListener {
                stopAlarm(this@FindMyPhoneActivity)
                finish()
            }
        }

        layout.addView(title)
        layout.addView(subtitle)
        layout.addView(dismissBtn)
        setContentView(layout)
    }

    override fun onDestroy() {
        stopAlarm(this)
        super.onDestroy()
    }

    companion object {
        private var mediaPlayer: MediaPlayer? = null
        private var previousAlarmVolume: Int? = null
        private var previousInterruptionFilter: Int? = null

        fun startAlarmAndOpenScreen(context: Context) {
            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

            // Temporarily override DND if policy access is granted
            if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && nm.isNotificationPolicyAccessGranted) {
                previousInterruptionFilter = nm.currentInterruptionFilter
                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
            }

            // Temporarily raise alarm stream volume
            if (audioManager != null) {
                previousAlarmVolume = audioManager.getStreamVolume(AudioManager.STREAM_ALARM)
                val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
                audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxVol, 0)
            }

            stopPlayerOnly()
            val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

            if (alarmUri != null) {
                mediaPlayer = MediaPlayer().apply {
                    setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    setDataSource(context, alarmUri)
                    isLooping = true
                    prepare()
                    start()
                }
            }

            val intent = android.content.Intent(context, FindMyPhoneActivity::class.java).apply {
                addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            context.startActivity(intent)
        }

        fun stopAlarm(context: Context) {
            stopPlayerOnly()
            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            previousAlarmVolume?.let { prev ->
                audioManager?.setStreamVolume(AudioManager.STREAM_ALARM, prev, 0)
            }
            previousAlarmVolume = null

            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && nm.isNotificationPolicyAccessGranted) {
                previousInterruptionFilter?.let { filter ->
                    nm.setInterruptionFilter(filter)
                }
            }
            previousInterruptionFilter = null
        }

        private fun stopPlayerOnly() {
            try {
                mediaPlayer?.stop()
                mediaPlayer?.release()
            } catch (_: Exception) {
            }
            mediaPlayer = null
        }
    }
}
