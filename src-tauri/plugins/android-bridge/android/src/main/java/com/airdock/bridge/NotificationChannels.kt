package com.airdock.bridge

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build

/**
 * Registers Air-dock's notification channels on app startup so Android 13+
 * Settings recognizes that Air-dock uses notifications immediately on launch.
 */
object NotificationChannels {
    const val SYNC_CHANNEL_ID = "airdock_sync_channel"
    const val MIRROR_CHANNEL_ID = "airdock_screen_mirror"

    fun registerAll(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(NotificationManager::class.java) ?: return

        val syncChannel = NotificationChannel(
            SYNC_CHANNEL_ID,
            "Air-dock Local Sync",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps offline Wi-Fi/hotspot device pairing and clipboard sync active"
            setShowBadge(false)
        }

        val mirrorChannel = NotificationChannel(
            MIRROR_CHANNEL_ID,
            "Air-dock Screen Mirror",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Active local screen mirroring session status"
            setShowBadge(false)
        }

        nm.createNotificationChannel(syncChannel)
        nm.createNotificationChannel(mirrorChannel)
    }
}
