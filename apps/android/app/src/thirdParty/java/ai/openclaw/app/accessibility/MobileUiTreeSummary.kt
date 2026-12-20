package ai.openclaw.app.accessibility

/**
 * Compact screen text inspired by OpenPhoneUse's TreeCompressor and ScreenBusy.
 * AccessibilitySnapshotter has already redacted password-like fields before
 * this formatter receives them.
 */
internal data class MobileUiTreeSummary(
  val text: String,
  val busy: Boolean,
)

internal object MobileUiTreeSummarizer {
  private const val MAX_LINES = 120
  private const val MAX_CHARS = 12_000
  private val busyPattern = Regex(
    """(?i)\b(loading|please wait|processing|working|updating|refreshing|signing in|connecting)\b|로딩|잠시만|처리 중|불러오는 중""",
  )

  fun summarize(snapshot: MobileUiSnapshot): MobileUiTreeSummary {
    val byRef = snapshot.nodes.associateBy { it.ref }
    val lines = ArrayList<String>(minOf(snapshot.nodes.size, MAX_LINES))
    var busy = false
    var charCount = 0

    for (node in snapshot.nodes) {
      val label = (node.text ?: node.contentDescription).orEmpty().replace(Regex("\\s+"), " ").trim()
      if (busyPattern.containsMatchIn(label) || node.role.contains("progress", ignoreCase = true)) {
        busy = true
      }

      val depth = depthOf(node, byRef).coerceIn(0, 4)
      val flags = buildList {
        if (node.clickable || "activate" in node.actions) add("clickable")
        if (node.editable || "set_text" in node.actions) add("editable")
        if (node.scrollable || "scroll_forward" in node.actions || "scroll_backward" in node.actions) add("scrollable")
        if (!node.enabled) add("disabled")
        if (node.focused) add("focused")
      }
      val text = label.take(160).let { if (it.isEmpty()) "" else " \"$it\"" }
      val bounds = node.boundsInScreen
      val centerX = (bounds.left + bounds.right) / 2
      val centerY = (bounds.top + bounds.bottom) / 2
      val line = "${"  ".repeat(depth)}[${node.ref}] ${node.role}$text" +
        (if (flags.isEmpty()) "" else " ${flags.joinToString(" ")}") +
        " ($centerX,$centerY)"
      if (lines.size >= MAX_LINES || charCount + line.length > MAX_CHARS) break
      lines += line
      charCount += line.length + 1
    }

    val header = buildString {
      append("app: ").append(snapshot.packageName ?: "unknown")
      snapshot.windowTitle?.takeIf { it.isNotBlank() }?.let { append(" | ").append(it.take(120)) }
      append(" | ").append(snapshot.nodes.size).append(" visible nodes")
      if (busy) append(" | screen may still be loading")
    }
    return MobileUiTreeSummary(text = (listOf(header) + lines).joinToString("\n"), busy = busy)
  }

  private fun depthOf(node: MobileUiNode, byRef: Map<String, MobileUiNode>): Int {
    var depth = 0
    var parent = node.parentRef
    val seen = HashSet<String>()
    while (parent != null && depth < 8 && seen.add(parent)) {
      parent = byRef[parent]?.parentRef
      depth += 1
    }
    return depth
  }
}
