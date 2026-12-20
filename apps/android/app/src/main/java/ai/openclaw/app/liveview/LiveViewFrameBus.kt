package ai.openclaw.app.liveview

import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import java.util.concurrent.atomic.AtomicLong

/**
 * A bounded, in-process handoff for live screen frames.
 *
 * Consumers can observe frames without retaining a recording or creating an unbounded queue.
 */
data class LiveViewScreenMark(
  val index: Int,
  val left: Int,
  val top: Int,
  val right: Int,
  val bottom: Int,
)

data class LiveViewFrame(
  val sequence: Long,
  val capturedAtElapsedMs: Long,
  val width: Int,
  val height: Int,
  val jpeg: ByteArray,
)

/** Publishes the active state and newest frames to an in-process SEDANCE adapter. */
object LiveViewFrameBus {
  private val sequence = AtomicLong()
  private val mutableActive = MutableStateFlow(false)
  private val mutableGatewaySharingApproved = MutableStateFlow(false)
  private val mutableFrames = MutableSharedFlow<LiveViewFrame>(
    replay = 0,
    extraBufferCapacity = 1,
    onBufferOverflow = BufferOverflow.DROP_OLDEST,
  )
  @Volatile private var latestScreenMarks: List<LiveViewScreenMark> = emptyList()

  /** Whether Android screen sharing is currently active. */
  val active: StateFlow<Boolean> = mutableActive

  /** A bounded stream of JPEG frames; slow consumers receive the newest frame. */
  val frames: SharedFlow<LiveViewFrame> = mutableFrames

  /** Explicit in-app consent to forward captured frames to the paired SEDANCE Gateway. */
  val gatewaySharingApproved: StateFlow<Boolean> = mutableGatewaySharingApproved

  fun setGatewaySharingApproved(value: Boolean) {
    mutableGatewaySharingApproved.value = value
  }

  /** Latest actionable UI bounds, used only to annotate live preview frames in memory. */
  fun setScreenMarks(marks: List<LiveViewScreenMark>) {
    latestScreenMarks = marks.take(80).toList()
  }

  fun screenMarks(): List<LiveViewScreenMark> = latestScreenMarks

  /** Updates the visible session state. */
  fun setActive(value: Boolean) {
    mutableActive.value = value
    if (!value) {
      mutableGatewaySharingApproved.value = false
      latestScreenMarks = emptyList()
    }
  }

  /** Publishes one compressed frame without writing it to persistent storage. */
  fun publish(jpeg: ByteArray, capturedAtElapsedMs: Long, width: Int, height: Int) {
    if (mutableActive.value && jpeg.isNotEmpty()) {
      mutableFrames.tryEmit(
        LiveViewFrame(sequence.incrementAndGet(), capturedAtElapsedMs, width, height, jpeg),
      )
    }
  }
}
