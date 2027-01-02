package ai.openclaw.app.node

import ai.openclaw.app.accessibility.GlobalActionName
import ai.openclaw.app.accessibility.MobileUiAction
import ai.openclaw.app.accessibility.MobileUiNode
import ai.openclaw.app.accessibility.MobileUiSnapshot
import ai.openclaw.app.accessibility.MobileUiTreeSummarizer
import ai.openclaw.app.accessibility.ScrollDirection
import android.graphics.Rect
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class MobileUiHandlerTest {
  @Test
  fun snapshotJsonUsesStableTransportShape() {
    val snapshot =
      MobileUiSnapshot(
        id = "snapshot-1",
        capturedAtMs = 1234,
        packageName = "example.app",
        windowTitle = "Example",
        nodes =
          listOf(
            MobileUiNode(
              ref = "n0",
              parentRef = null,
              role = "button",
              text = "Continue",
              contentDescription = "Continue button",
              viewId = "example.app:id/continue",
              boundsInScreen = Rect(1, 2, 30, 40),
              clickable = true,
              editable = false,
              scrollable = false,
              enabled = true,
              focused = false,
              actions = listOf("activate"),
            ),
          ),
      )

    val payload = Json.parseToJsonElement(mobileUiSnapshotJson(snapshot)) as JsonObject
    val node = (payload["nodes"] as JsonArray).single() as JsonObject

    assertEquals("snapshot-1", payload["snapshotId"]?.jsonPrimitive?.content)
    assertEquals("example.app", payload["package"]?.jsonPrimitive?.content)
    assertEquals(false, payload["busy"]?.jsonPrimitive?.content?.toBoolean())
    assertEquals(true, payload["summary"]?.jsonPrimitive?.content?.contains("[n0] button \"Continue\" clickable"))
    assertEquals(listOf("1", "2", "30", "40"), (node["bounds"] as JsonArray).map { it.jsonPrimitive.content })
    assertEquals("true", ((node["flags"] as JsonObject)["clickable"])?.jsonPrimitive?.content)
    assertEquals("activate", (node["actions"] as JsonArray).single().jsonPrimitive.content)
  }

  @Test
  fun compactTreeSummaryKeepsActionableLabelsAndDetectsLoading() {
    val snapshot =
      MobileUiSnapshot(
        id = "snapshot-summary",
        capturedAtMs = 1234,
        packageName = "example.app",
        windowTitle = "Example",
        nodes =
          listOf(
            MobileUiNode(
              ref = "n0",
              parentRef = null,
              role = "container",
              text = null,
              contentDescription = null,
              viewId = null,
              boundsInScreen = Rect(0, 0, 100, 100),
              clickable = false,
              editable = false,
              scrollable = false,
              enabled = true,
              focused = false,
              actions = emptyList(),
            ),
            MobileUiNode(
              ref = "n1",
              parentRef = "n0",
              role = "button",
              text = "Continue",
              contentDescription = null,
              viewId = null,
              boundsInScreen = Rect(10, 20, 30, 40),
              clickable = true,
              editable = false,
              scrollable = false,
              enabled = true,
              focused = false,
              actions = listOf("activate"),
            ),
            MobileUiNode(
              ref = "n2",
              parentRef = "n0",
              role = "text",
              text = "Loading, please wait",
              contentDescription = null,
              viewId = null,
              boundsInScreen = Rect(10, 50, 90, 80),
              clickable = false,
              editable = false,
              scrollable = false,
              enabled = true,
              focused = false,
              actions = emptyList(),
            ),
          ),
      )

    val summary = MobileUiTreeSummarizer.summarize(snapshot)
    assertEquals(true, summary.busy)
    assertEquals(true, summary.text.contains("[n1] button \"Continue\" clickable (20,30)"))
    assertEquals(true, summary.text.contains("screen may still be loading"))
  }

  @Test
  fun actParserMapsEverySupportedAction() {
    assertEquals(MobileUiAction.LongPress("n1"), parse(action("long_press", "\"ref\":\"n1\"")))
    assertEquals(MobileUiAction.Activate("n1"), parse(action("activate", "\"ref\":\"n1\"")))
    assertEquals(
      MobileUiAction.SetText("n2", "hello"),
      parse(action("set_text", "\"ref\":\"n2\",\"text\":\"hello\"")),
    )
    assertEquals(
      MobileUiAction.Scroll("n3", ScrollDirection.Backward),
      parse(action("scroll", "\"ref\":\"n3\",\"direction\":\"backward\"")),
    )
    assertEquals(MobileUiAction.Tap(10, 20), parse(action("tap", "\"x\":10,\"y\":20")))
    assertEquals(
      MobileUiAction.Swipe(1, 2, 3, 4, 500),
      parse(action("swipe", "\"x1\":1,\"y1\":2,\"x2\":3,\"y2\":4,\"durationMs\":500")),
    )
    assertEquals(
      MobileUiAction.GlobalAction(GlobalActionName.Notifications),
      parse(action("global_action", "\"name\":\"notifications\"")),
    )
    assertEquals(MobileUiAction.Wait(250), parse(action("wait", "\"ms\":250")))
  }

  @Test
  fun actParserRejectsMalformedRequests() {
    assertNull(parseMobileUiActRequest(null))
    assertNull(parseMobileUiActRequest("{}"))
    assertNull(parseMobileUiActRequest(action("scroll", "\"ref\":\"n1\",\"direction\":\"sideways\"")))
  }

  @Test
  fun observeMapsDisconnectedServiceToStructuredError() =
    runTest {
      val result = MobileUiHandler().handleObserve(null)

      assertEquals(false, result.ok)
      assertEquals("SERVICE_DISABLED", result.error?.code)
    }

  private fun parse(raw: String): MobileUiAction? = parseMobileUiActRequest(raw)?.action

  private fun action(
    type: String,
    fields: String,
  ): String = """{"snapshotId":"snapshot-1","action":{"type":"$type",$fields}}"""
}
