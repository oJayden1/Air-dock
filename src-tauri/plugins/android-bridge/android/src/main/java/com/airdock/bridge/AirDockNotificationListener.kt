package com.airdock.bridge

import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.ConcurrentHashMap

data class ReplyActionHandle(
    val pendingIntent: PendingIntent,
    val remoteInput: RemoteInput
)

/**
 * Mirrors incoming Android notifications to paired Windows devices and executes
 * inline quick-replies sent back from Windows.
 */
class AirDockNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
    }

    override fun onListenerDisconnected() {
        if (instance === this) {
            instance = null
        }
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null || sbn.packageName == packageName) return
        val notif = sbn.notification ?: return
        if ((notif.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        val extras = notif.extras ?: Bundle.EMPTY
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
        val body = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
        if (title.isEmpty() && body.isEmpty()) return

        val notifId = sbn.key ?: "${sbn.packageName}:${sbn.id}"
        val replyAction = findReplyAction(notif)
        if (replyAction != null) {
            replyActions[notifId] = replyAction
        }

        val appLabel = try {
            val appInfo = packageManager.getApplicationInfo(sbn.packageName, 0)
            packageManager.getApplicationLabel(appInfo).toString()
        } catch (_: Exception) {
            sbn.packageName
        }

        AirDockBridgePlugin.activeInstance?.emitMirroredNotification(
            id = notifId,
            appName = appLabel,
            title = title,
            body = body,
            timestampMs = sbn.postTime,
            canReply = replyAction != null
        )
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val notifId = sbn.key ?: "${sbn.packageName}:${sbn.id}"
        replyActions.remove(notifId)
        AirDockBridgePlugin.activeInstance?.emitNotificationDismissed(notifId)
    }

    private fun findReplyAction(notif: Notification): ReplyActionHandle? {
        val actions = notif.actions ?: return null
        for (action in actions) {
            val inputs = action.remoteInputs ?: continue
            for (input in inputs) {
                if (action.actionIntent != null) {
                    return ReplyActionHandle(action.actionIntent, input)
                }
            }
        }
        return null
    }

    companion object {
        @Volatile
        var instance: AirDockNotificationListener? = null

        private val replyActions = ConcurrentHashMap<String, ReplyActionHandle>()

        fun executeQuickReply(notificationId: String, replyText: String): Boolean {
            val handle = replyActions[notificationId] ?: return false
            val ctx = instance ?: return false
            return try {
                val fillIntent = Intent()
                val bundle = Bundle().apply {
                    putCharSequence(handle.remoteInput.resultKey, replyText)
                }
                RemoteInput.addResultsToIntent(arrayOf(handle.remoteInput), fillIntent, bundle)
                handle.pendingIntent.send(ctx, 0, fillIntent)
                true
            } catch (_: Exception) {
                false
            }
        }
    }
}
