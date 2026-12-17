package ai.openclaw.app.devicecontrol

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.concurrent.atomic.AtomicReference

/**
 * User-opt-in Android UI bridge. It only exposes visible UI metadata and explicit tap/scroll actions.
 * Sensitive text fields are never copied into snapshots. No action is initiated automatically here.
 */
class SedanceAccessibilityService : AccessibilityService() {
    override fun onServiceConnected() {
        super.onServiceConnected()
        active.set(this)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit

    override fun onInterrupt() = Unit

    override fun onDestroy() {
        active.compareAndSet(this, null)
        super.onDestroy()
    }

    fun readVisibleTree(maxNodes: Int = DEFAULT_MAX_NODES): List<DeviceControlNode> {
        val root = rootInActiveWindow ?: return emptyList()
        val output = ArrayList<DeviceControlNode>()
        appendNode(root, output, 0, maxNodes.coerceIn(1, HARD_MAX_NODES))
        return output
    }

    /** Clicks the smallest visible clickable node containing the requested screen coordinate. */
    fun tapAt(x: Int, y: Int): Boolean {
        val root = rootInActiveWindow ?: return false
        val target = findSmallest(root) { node ->
            val bounds = Rect().also(node::getBoundsInScreen)
            node.isVisibleToUser && node.isEnabled && node.isClickable && bounds.contains(x, y)
        } ?: return false
        return target.performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    /** Scrolls the smallest visible scrollable node containing the coordinate. */
    fun scrollAt(x: Int, y: Int, forward: Boolean = true): Boolean {
        val root = rootInActiveWindow ?: return false
        val target = findSmallest(root) { node ->
            val bounds = Rect().also(node::getBoundsInScreen)
            node.isVisibleToUser && node.isEnabled && node.isScrollable && bounds.contains(x, y)
        } ?: return false
        return target.performAction(
            if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
            else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
        )
    }

    private fun appendNode(
        node: AccessibilityNodeInfo,
        out: MutableList<DeviceControlNode>,
        depth: Int,
        maxNodes: Int
    ) {
        if (out.size >= maxNodes || depth > MAX_DEPTH || !node.isVisibleToUser) return
        val rect = Rect()
        node.getBoundsInScreen(rect)
        val isPassword = node.isPassword
        out += DeviceControlNode(
            className = node.className?.toString(),
            text = if (isPassword) null else node.text?.toString()?.take(MAX_TEXT_LENGTH),
            description = if (isPassword) null else node.contentDescription?.toString()?.take(MAX_TEXT_LENGTH),
            viewId = node.viewIdResourceName,
            left = rect.left, top = rect.top, right = rect.right, bottom = rect.bottom,
            clickable = node.isClickable, scrollable = node.isScrollable,
            editable = node.isEditable, password = isPassword, enabled = node.isEnabled
        )
        for (index in 0 until node.childCount) {
            if (out.size >= maxNodes) break
            node.getChild(index)?.let { child -> appendNode(child, out, depth + 1, maxNodes) }
        }
    }

    private fun findSmallest(
        root: AccessibilityNodeInfo,
        predicate: (AccessibilityNodeInfo) -> Boolean
    ): AccessibilityNodeInfo? {
        var best: AccessibilityNodeInfo? = null
        var bestArea = Long.MAX_VALUE
        fun visit(node: AccessibilityNodeInfo, depth: Int) {
            if (depth > MAX_DEPTH) return
            if (predicate(node)) {
                val rect = Rect()
                node.getBoundsInScreen(rect)
                val area = rect.width().toLong() * rect.height().toLong()
                if (area in 1 until bestArea) {
                    best = node
                    bestArea = area
                }
            }
            for (index in 0 until node.childCount) {
                node.getChild(index)?.let { visit(it, depth + 1) }
            }
        }
        visit(root, 0)
        return best
    }

    companion object {
        private const val DEFAULT_MAX_NODES = 1200
        private const val HARD_MAX_NODES = 3000
        private const val MAX_DEPTH = 60
        private const val MAX_TEXT_LENGTH = 500
        private val active = AtomicReference<SedanceAccessibilityService?>(null)

        fun current(): SedanceAccessibilityService? = active.get()
    }
}

data class DeviceControlNode(
    val className: String?,
    val text: String?,
    val description: String?,
    val viewId: String?,
    val left: Int,
    val top: Int,
    val right: Int,
    val bottom: Int,
    val clickable: Boolean,
    val scrollable: Boolean,
    val editable: Boolean,
    val password: Boolean,
    val enabled: Boolean
)
