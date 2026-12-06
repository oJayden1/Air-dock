package com.airdock.bridge

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.view.accessibility.AccessibilityEvent

/**
 * Executes remote tap, drag/swipe, and system navigation (Back, Home, Recents)
 * commands sent from Windows over the local WebSocket using Android's Accessibility API
 * (zero ADB / zero Developer Options required).
 */
class AirDockAccessibilityService : AccessibilityService() {

    private var dragPath: Path? = null
    private var dragStartX: Float = 0f
    private var dragStartY: Float = 0f

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // No event monitoring needed; used for gesture & global action injection
    }

    override fun onInterrupt() {
        // Nothing to clean up
    }

    override fun onDestroy() {
        if (instance === this) {
            instance = null
        }
        super.onDestroy()
    }

    fun handleTouch(action: Int, normX: Float, normY: Float) {
        val dm = resources.displayMetrics
        val px = (normX.coerceIn(0f, 1f) * dm.widthPixels)
        val py = (normY.coerceIn(0f, 1f) * dm.heightPixels)

        when (action) {
            0 -> { // down
                dragStartX = px
                dragStartY = py
                dragPath = Path().apply { moveTo(px, py) }
            }
            2 -> { // move
                dragPath?.lineTo(px, py)
            }
            1 -> { // up -> dispatch tap or drag gesture
                val path = dragPath ?: Path().apply { moveTo(px, py) }
                path.lineTo(px, py)
                dragPath = null

                val dx = kotlin.math.abs(px - dragStartX)
                val dy = kotlin.math.abs(py - dragStartY)
                val durationMs = if (dx < 12f && dy < 12f) 40L else 180L

                val gesture = GestureDescription.Builder()
                    .addStroke(GestureDescription.StrokeDescription(path, 0, durationMs))
                    .build()
                dispatchGesture(gesture, null, null)
            }
        }
    }

    fun handleSystemAction(actionName: String): Boolean {
        return when (actionName) {
            "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
            "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
            else -> false
        }
    }

    companion object {
        @Volatile
        var instance: AirDockAccessibilityService? = null
    }
}
