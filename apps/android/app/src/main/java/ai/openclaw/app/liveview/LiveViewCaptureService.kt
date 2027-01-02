package ai.openclaw.app.liveview

import ai.openclaw.app.R
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import androidx.core.app.NotificationCompat

/**
 * Captures screen frames only after the user approves Android's system screen-share prompt.
 *
 * Frames are published in-process and are not saved to disk by this service.
 */
class LiveViewCaptureService : Service() {
  private var projection: MediaProjection? = null
  private var virtualDisplay: VirtualDisplay? = null
  private var imageReader: ImageReader? = null
  private var captureThread: HandlerThread? = null
  private var captureHandler: Handler? = null
  private var lastFrameAtMs = 0L

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopCapture()
        stopSelf(startId)
        return START_NOT_STICKY
      }
      ACTION_START -> startCapture(intent)
      else -> stopSelf(startId)
    }
    return START_NOT_STICKY
  }

  private fun startCapture(intent: Intent) {
    if (projection != null) return
    val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0)
    val resultData = intent.parcelableIntentExtra(EXTRA_RESULT_DATA) ?: run {
      stopSelf()
      return
    }

    createNotificationChannel()
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    try {
      val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      val mediaProjection = requireNotNull(manager.getMediaProjection(resultCode, resultData)) { "MediaProjection was not granted" }
      projection = mediaProjection
      mediaProjection.registerCallback(
        object : MediaProjection.Callback() {
          override fun onStop() {
            stopCapture()
            stopSelf()
          }
        },
        Handler(mainLooper),
      )
      beginFrameCapture(mediaProjection)
      LiveViewFrameBus.setActive(true)
    } catch (_: SecurityException) {
      stopCapture()
      stopSelf()
    } catch (_: RuntimeException) {
      stopCapture()
      stopSelf()
    }
  }

  private fun beginFrameCapture(mediaProjection: MediaProjection) {
    val metrics = resources.displayMetrics
    val width = metrics.widthPixels.coerceAtLeast(1)
    val height = metrics.heightPixels.coerceAtLeast(1)
    val densityDpi = metrics.densityDpi.coerceAtLeast(1)

    captureThread = HandlerThread("sedance-live-view").also { it.start() }
    captureHandler = Handler(captureThread!!.looper)
    imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2).also { reader ->
      reader.setOnImageAvailableListener({ source ->
        val now = SystemClock.elapsedRealtime()
        if (now - lastFrameAtMs < MIN_FRAME_INTERVAL_MS) {
          source.acquireLatestImage()?.close()
          return@setOnImageAvailableListener
        }
        val image = source.acquireLatestImage() ?: return@setOnImageAvailableListener
        try {
          val plane = image.planes.firstOrNull() ?: return@setOnImageAvailableListener
          val pixelStride = plane.pixelStride
          val rowStride = plane.rowStride
          val paddedWidth = (rowStride / pixelStride).coerceAtLeast(width)
          val bitmap = Bitmap.createBitmap(paddedWidth, image.height, Bitmap.Config.ARGB_8888)
          bitmap.copyPixelsFromBuffer(plane.buffer)
          val cropped = Bitmap.createBitmap(bitmap, 0, 0, width, image.height)
          if (cropped !== bitmap) bitmap.recycle()
          val scale = minOf(1f, MAX_FRAME_WIDTH.toFloat() / cropped.width.toFloat())
          val output = if (scale < 1f) {
            Bitmap.createScaledBitmap(
              cropped,
              (cropped.width * scale).toInt().coerceAtLeast(1),
              (cropped.height * scale).toInt().coerceAtLeast(1),
              true,
            ).also { if (it !== cropped) cropped.recycle() }
          } else {
            cropped
          }
          LiveViewScreenMarkPainter.paint(output, LiveViewFrameBus.screenMarks(), width, height)
          val bytes = java.io.ByteArrayOutputStream().use { stream ->
            output.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, stream)
            stream.toByteArray()
          }
          LiveViewFrameBus.publish(bytes, now, output.width, output.height)
          output.recycle()
          lastFrameAtMs = now
        } catch (_: RuntimeException) {
          // A dropped frame must not terminate the user's screen-share session.
        } finally {
          image.close()
        }
      }, captureHandler)
    }

    virtualDisplay = mediaProjection.createVirtualDisplay(
      "SEDANCE Live View",
      width,
      height,
      densityDpi,
      DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
      imageReader!!.surface,
      null,
      captureHandler,
    )
  }

  private fun stopCapture() {
    LiveViewFrameBus.setActive(false)
    runCatching { virtualDisplay?.release() }
    virtualDisplay = null
    runCatching { imageReader?.setOnImageAvailableListener(null, null) }
    runCatching { imageReader?.close() }
    imageReader = null
    runCatching { projection?.stop() }
    projection = null
    captureThread?.quitSafely()
    captureThread = null
    captureHandler = null
    stopForeground(STOP_FOREGROUND_REMOVE)
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "SEDANCE Live View", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shows when SEDANCE is allowed to view this screen."
      },
    )
  }

  private fun buildNotification(): Notification {
    val stopIntent = PendingIntent.getService(
      this,
      1,
      Intent(this, LiveViewCaptureService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_menu_view)
      .setContentTitle(getString(R.string.live_view_notification_title))
      .setContentText(getString(R.string.live_view_notification_text))
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .addAction(android.R.drawable.ic_media_pause, getString(R.string.live_view_notification_stop), stopIntent)
      .build()
  }

  override fun onDestroy() {
    stopCapture()
    super.onDestroy()
  }

  private fun Intent.parcelableIntentExtra(name: String): Intent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      getParcelableExtra(name, Intent::class.java)
    } else {
      @Suppress("DEPRECATION")
      getParcelableExtra(name)
    }

  companion object {
    const val ACTION_START = "ai.openclaw.app.liveview.START"
    const val ACTION_STOP = "ai.openclaw.app.liveview.STOP"
    const val EXTRA_RESULT_CODE = "ai.openclaw.app.liveview.RESULT_CODE"
    const val EXTRA_RESULT_DATA = "ai.openclaw.app.liveview.RESULT_DATA"

    private const val CHANNEL_ID = "sedance-live-view"
    private const val NOTIFICATION_ID = 4107
    private const val MIN_FRAME_INTERVAL_MS = 250L
    private const val MAX_FRAME_WIDTH = 960
    private const val JPEG_QUALITY = 62
  }
}
