package com.arcafold.memoryimage

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import java.io.ByteArrayInputStream
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

/**
 * Decrypted images, in memory only: the app's answer to the web's object URLs. JavaScript
 * hands over decrypted image bytes and gets back an id to show them by; nothing is ever
 * written to disk. The bytes stay until released, and pictures decoded from them (no larger
 * than they're shown, turned upright) are kept in a cache of limited size, decoded again off
 * the main thread when needed.
 */
object MemoryImages {
  private val images = ConcurrentHashMap<String, ByteArray>()
  private val nextId = AtomicLong()
  private val decoder = Executors.newFixedThreadPool(2)
  private val main = Handler(Looper.getMainLooper())

  /** Decoded pictures, up to an eighth of what the app may use, by id and size. */
  private val bitmaps =
    object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 8).toInt()) {
      override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount
    }

  /** Keeps `bytes` (the caller hands them over) and returns the id to show them by. */
  fun put(bytes: ByteArray): String {
    val id = "memory:${nextId.incrementAndGet()}"
    images[id] = bytes
    return id
  }

  /** Forgets an image, wiping its bytes. */
  fun release(id: String) {
    images.remove(id)?.fill(0)
    val prefix = "$id@"
    for (key in bitmaps.snapshot().keys) if (key.startsWith(prefix)) bitmaps.remove(key)
  }

  /** Forgets every image: on lock and sign-out. */
  fun clear() {
    for (id in images.keys.toList()) release(id)
    bitmaps.evictAll()
  }

  /**
   * Hands the picture for `id`, at most `maxSide` pixels on its longer side, to `show` on the
   * main thread: at once if it's decoded already, otherwise once it has been decoded in the
   * background. Unknown ids, and bytes that aren't a picture, reach `show` as null.
   */
  fun load(id: String, maxSide: Int, show: (Bitmap?) -> Unit) {
    val key = "$id@$maxSide"
    bitmaps.get(key)?.let {
      show(it)
      return
    }
    decoder.execute {
      val bitmap = images[id]?.let { decode(it, maxSide) }
      if (bitmap != null && images.containsKey(id)) bitmaps.put(key, bitmap)
      main.post { show(if (images.containsKey(id)) bitmap else null) }
    }
  }

  /** The largest side a picture is decoded at for the AI models (previews are 640). */
  private const val LOOK_SIDE = 2048

  /** The picture for `id`, decoded whole for the AI models, or null. Runs on the caller's thread. */
  private fun forLooking(id: String): Bitmap? {
    val key = "$id@look"
    bitmaps.get(key)?.let { return it }
    val bitmap = images[id]?.let { decode(it, LOOK_SIDE) } ?: return null
    if (images.containsKey(id)) bitmaps.put(key, bitmap)
    return bitmap
  }

  /** The decoded picture's width and height, upright; null for an unknown id or bad bytes. */
  fun size(id: String): Pair<Int, Int>? = forLooking(id)?.let { Pair(it.width, it.height) }

  /**
   * RGBA pixels of a size × size black square with the picture drawn on it through
   * `transform` (a canvas setTransform's a, b, c, d, e, f), for the AI models. When the
   * transform shrinks a lot, the picture is first halved step by step, so every pixel counts
   * (like a browser's high-quality smoothing) instead of a few being sampled.
   */
  fun draw(id: String, size: Int, transform: DoubleArray, smooth: Boolean): ByteArray? {
    var source = forLooking(id) ?: return null
    var a = transform[0]
    var b = transform[1]
    var c = transform[2]
    var d = transform[3]
    val halved = mutableListOf<Bitmap>()
    try {
      if (smooth) {
        while (Math.hypot(a, b) < 0.5 && source.width >= 2 && source.height >= 2) {
          val next = Bitmap.createScaledBitmap(source, source.width / 2, source.height / 2, true)
          a *= source.width.toDouble() / next.width
          b *= source.width.toDouble() / next.width
          c *= source.height.toDouble() / next.height
          d *= source.height.toDouble() / next.height
          halved.add(next)
          source = next
        }
      }
      val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(out)
      canvas.drawColor(Color.BLACK)
      val matrix = Matrix()
      matrix.setValues(
        floatArrayOf(
          a.toFloat(), c.toFloat(), transform[4].toFloat(),
          b.toFloat(), d.toFloat(), transform[5].toFloat(),
          0f, 0f, 1f,
        )
      )
      canvas.drawBitmap(source, matrix, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
      val pixels = ByteBuffer.allocate(size * size * 4)
      out.copyPixelsToBuffer(pixels)
      out.recycle()
      return pixels.array()
    } finally {
      for (bitmap in halved) bitmap.recycle()
    }
  }

  /**
   * A JPEG preview of the picture for `id`, no larger than `maxSide`, upright, with the
   * picture's own width and height (upright too); null for an unknown id or bad bytes. For a
   * photo whose bytes are already here (an import), as PhotoPicker's previewAsync is for a
   * picked one. Runs on the caller's thread.
   */
  fun preview(id: String, maxSide: Int, quality: Int): Triple<ByteArray, Int, Int>? {
    val bytes = images[id] ?: return null
    var longest = 0
    var shortest = 0
    val bitmap =
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { decoder, info, _ ->
            longest = maxOf(info.size.width, info.size.height)
            shortest = minOf(info.size.width, info.size.height)
            if (longest > maxSide) {
              val scale = maxSide.toDouble() / longest
              decoder.setTargetSize(
                maxOf(1, (info.size.width * scale).toInt()),
                maxOf(1, (info.size.height * scale).toInt()),
              )
            }
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
          }
        } else {
          val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
          longest = maxOf(bounds.outWidth, bounds.outHeight)
          shortest = minOf(bounds.outWidth, bounds.outHeight)
          decodeWithBitmapFactory(bytes, maxSide)
        }
      } catch (error: Exception) {
        null
      } catch (error: OutOfMemoryError) {
        null
      } ?: return null
    var shown = bitmap
    val side = maxOf(shown.width, shown.height)
    if (side > maxSide) {
      val scale = maxSide.toFloat() / side
      shown = Bitmap.createScaledBitmap(bitmap, maxOf(1, (bitmap.width * scale).toInt()), maxOf(1, (bitmap.height * scale).toInt()), true)
      if (shown !== bitmap) bitmap.recycle()
    }
    // The decoder turns the picture upright; the photo's size follows the same way round.
    val wide = shown.width >= shown.height
    val out = java.io.ByteArrayOutputStream()
    shown.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), out)
    shown.recycle()
    return Triple(out.toByteArray(), if (wide) longest else shortest, if (wide) shortest else longest)
  }

  private fun decode(bytes: ByteArray, maxSide: Int): Bitmap? =
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) decodeWithImageDecoder(bytes, maxSide)
      else decodeWithBitmapFactory(bytes, maxSide)
    } catch (error: Exception) {
      null
    } catch (error: OutOfMemoryError) {
      null
    }

  /** Android 9 and later: also reads HEIC, and turns the picture upright by itself. */
  private fun decodeWithImageDecoder(bytes: ByteArray, maxSide: Int): Bitmap {
    val source = ImageDecoder.createSource(ByteBuffer.wrap(bytes))
    return ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
      val longest = maxOf(info.size.width, info.size.height)
      if (longest > maxSide) {
        val scale = maxSide.toDouble() / longest
        decoder.setTargetSize(
          maxOf(1, (info.size.width * scale).toInt()),
          maxOf(1, (info.size.height * scale).toInt()),
        )
      }
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
    }
  }

  private fun decodeWithBitmapFactory(bytes: ByteArray, maxSide: Int): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: return null
    val degrees =
      when (
        ExifInterface(ByteArrayInputStream(bytes))
          .getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
      ) {
        ExifInterface.ORIENTATION_ROTATE_90 -> 90f
        ExifInterface.ORIENTATION_ROTATE_180 -> 180f
        ExifInterface.ORIENTATION_ROTATE_270 -> 270f
        else -> 0f
      }
    if (degrees == 0f) return bitmap
    val turned = Matrix().apply { postRotate(degrees) }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, turned, true)
  }
}
