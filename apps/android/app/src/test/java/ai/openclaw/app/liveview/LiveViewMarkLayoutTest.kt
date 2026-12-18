package ai.openclaw.app.liveview

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveViewMarkLayoutTest {
  @Test
  fun labelsUseMobileUiNodeReferencesAndStayInsideFrame() {
    val tags = LiveViewMarkLayout.place(
      marks = listOf(
        LiveViewScreenMark(index = 0, left = 10, top = 20, right = 120, bottom = 160),
        LiveViewScreenMark(index = 4, left = 140, top = 40, right = 280, bottom = 180),
      ),
      scale = 0.5f,
      width = 200,
      height = 400,
      measure = { it.length * 8f },
    )

    assertEquals(listOf("n0", "n4"), tags.map { it.label })
    assertTrue(tags.all { it.tag.left >= 0f && it.tag.top >= 0f })
    assertTrue(tags.all { it.tag.right <= 200f && it.tag.bottom <= 400f })
    assertTrue(tags.all { it.outline.right > it.outline.left && it.outline.bottom > it.outline.top })
  }

  @Test
  fun invalidScaleProducesNoMarks() {
    assertTrue(
      LiveViewMarkLayout.place(
        marks = listOf(LiveViewScreenMark(0, 0, 0, 20, 20)),
        scale = 0f,
        width = 100,
        height = 100,
        measure = { 10f },
      ).isEmpty(),
    )
  }
}
