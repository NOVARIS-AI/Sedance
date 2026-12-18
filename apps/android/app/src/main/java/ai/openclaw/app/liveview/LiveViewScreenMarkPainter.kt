package ai.openclaw.app.liveview

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF

/**
 * Set-of-Mark layout and drawing adapted from OpenPhoneUse:
 * https://github.com/joungminsung/OpenPhoneUse
 * Upstream commit: de9fb5dd645c2c9c1ef338f6e4e2f95019bb44ad
 * Copyright (c) 2026 joungminsung. Used under the MIT License; see
 * apps/android/THIRD_PARTY_LICENSES/OpenPhoneUse-MIT.txt.
 *
 * Labels use the SEDANCE node reference format (n0, n1, ...) so marked frames
 * line up with the accessibility snapshot returned by mobile.ui.observe.
 */
internal object LiveViewMarkLayout {
  internal data class Box(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    fun overlaps(other: Box): Boolean =
      left < other.right && other.left < right && top < other.bottom && other.top < bottom
  }

  internal data class Tag(
    val index: Int,
    val label: String,
    val outline: Box,
    val tag: Box,
    val padding: Float,
  )

  fun textSize(width: Int, height: Int): Float = (maxOf(width, height) / 60f).coerceIn(11f, 28f)

  fun place(
    marks: List<LiveViewScreenMark>,
    scale: Float,
    width: Int,
    height: Int,
    measure: (String) -> Float,
  ): List<Tag> {
    if (scale <= 0f || width <= 0 || height <= 0) return emptyList()
    val size = textSize(width, height)
    val padding = size / 6f
    val tagHeight = size + 2f * padding
    val placed = ArrayList<Tag>(marks.size)

    for (mark in marks.take(80)) {
      val outline = Box(
        (mark.left * scale).coerceIn(0f, width.toFloat()),
        (mark.top * scale).coerceIn(0f, height.toFloat()),
        (mark.right * scale).coerceIn(0f, width.toFloat()),
        (mark.bottom * scale).coerceIn(0f, height.toFloat()),
      )
      if (outline.right - outline.left < 1f || outline.bottom - outline.top < 1f) continue

      val label = "n${mark.index}"
      val tagWidth = measure(label) + 2f * padding
      val corners = listOf(
        outline.left to outline.top,
        outline.right - tagWidth to outline.top,
        outline.left to outline.bottom - tagHeight,
        outline.right - tagWidth to outline.bottom - tagHeight,
        outline.left to outline.top - tagHeight,
      ).map { (x, y) ->
        val left = x.coerceIn(0f, maxOf(0f, width - tagWidth))
        val top = y.coerceIn(0f, maxOf(0f, height - tagHeight))
        Box(left, top, left + tagWidth, top + tagHeight)
      }
      val tag = corners.firstOrNull { candidate -> placed.none { it.tag.overlaps(candidate) } }
        ?: corners.first()
      placed += Tag(mark.index, label, outline, tag, padding)
    }
    return placed
  }
}

internal object LiveViewScreenMarkPainter {
  private val colors = intArrayOf(
    Color.rgb(230, 25, 75),
    Color.rgb(0, 130, 200),
    Color.rgb(60, 160, 60),
    Color.rgb(245, 130, 48),
    Color.rgb(145, 30, 180),
    Color.rgb(0, 128, 128),
    Color.rgb(170, 110, 40),
    Color.rgb(128, 0, 0),
  )

  fun paint(bitmap: Bitmap, marks: List<LiveViewScreenMark>, displayWidth: Int, displayHeight: Int) {
    if (!bitmap.isMutable || marks.isEmpty() || displayWidth <= 0 || displayHeight <= 0) return
    val scale = minOf(bitmap.width.toFloat() / displayWidth, bitmap.height.toFloat() / displayHeight)
    val canvas = Canvas(bitmap)
    val textSize = LiveViewMarkLayout.textSize(bitmap.width, bitmap.height)
    val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      this.textSize = textSize
      isFakeBoldText = true
    }
    val outline = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = maxOf(1.5f, textSize / 9f)
    }
    val fill = Paint().apply { style = Paint.Style.FILL }
    val tags = LiveViewMarkLayout.place(marks, scale, bitmap.width, bitmap.height) { text.measureText(it) }

    for (tag in tags) {
      outline.color = colors[tag.index % colors.size]
      canvas.drawRect(RectF(tag.outline.left, tag.outline.top, tag.outline.right, tag.outline.bottom), outline)
    }
    // Draw labels last so element outlines never cross their numbers.
    for (tag in tags) {
      fill.color = colors[tag.index % colors.size]
      canvas.drawRect(RectF(tag.tag.left, tag.tag.top, tag.tag.right, tag.tag.bottom), fill)
      canvas.drawText(
        tag.label,
        tag.tag.left + tag.padding,
        tag.tag.bottom - tag.padding - text.descent() / 2f,
        text,
      )
    }
  }
}
