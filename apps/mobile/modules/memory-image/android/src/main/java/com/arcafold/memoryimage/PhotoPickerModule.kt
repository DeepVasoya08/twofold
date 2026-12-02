package com.arcafold.memoryimage

import android.app.Activity
import android.content.ClipData
import android.content.ContentUris
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.jni.ArrayBuffer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import android.os.ParcelFileDescriptor
import java.io.ByteArrayOutputStream
import java.io.FilterInputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.util.zip.CRC32
import java.util.zip.DataFormatException
import java.util.zip.Inflater

private const val PICK_REQUEST = 0xA5D0
private const val PICK_MAX = 100
private const val DELETE_REQUEST = 0xA5D1
private const val PICK_FILES_REQUEST = 0xA5D2
private const val PICKER_AUTHORITY = "com.android.providers.media.photopicker"
/** The most read from a zip at once for its directory, as the shared reader allows. */
private const val MAX_RANGE = 256L * 1024 * 1024 + 128 * 1024
/** The biggest file read out of a zip, as the shared reader allows. */
private const val MAX_ENTRY = 512L * 1024 * 1024

/** Reads at most `left` bytes of `input`, then says it has ended. */
private class LimitedInput(input: InputStream, private var left: Long) : FilterInputStream(input) {
  override fun read(): Int {
    if (left <= 0) return -1
    val byte = super.read()
    if (byte >= 0) left -= 1
    return byte
  }

  override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
    if (left <= 0) return -1
    val read = super.read(buffer, offset, minOf(length.toLong(), left).toInt())
    if (read > 0) left -= read
    return read
  }
}

/**
 * Picks photos with Android's own photo picker and reads them for upload, all in memory:
 * the app needs no storage permission, sees only the photos picked, and never writes a copy
 * (or a preview) to disk.
 */
class PhotoPickerModule : Module() {
  private var pending: Promise? = null
  /** Someone waiting on the file picker. */
  private var pendingFiles: Promise? = null
  /** A delete Android is asking about: who's waiting, and how many it asks to delete. */
  private var pendingDelete: Pair<Promise, Int>? = null
  /** Of the photos in that delete, how many Android can't delete. */
  private var deleteKept = 0

  private val resolver
    get() = appContext.reactContext?.contentResolver
      ?: throw CodedException("ERR_NO_CONTEXT", "Arcafold isn't ready.", null)

  override fun definition() = ModuleDefinition {
    Name("ArcafoldPhotoPicker")

    AsyncFunction("pickAsync") { promise: Promise -> openPicker(promise, true) }

    /** Android's photo picker for one photo only (a profile photo). */
    AsyncFunction("pickOneAsync") { promise: Promise -> openPicker(promise, false) }

    /**
     * Opens Android's file picker for any kind of file (documents, PDFs, anything). The app
     * sees only the files picked, and reads them later the same way as photos.
     */
    AsyncFunction("pickFilesAsync") { promise: Promise ->
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_NO_ACTIVITY", "Arcafold isn't on screen.", null)
      pendingFiles?.resolve(emptyList<Map<String, Any>>())
      pendingFiles = promise
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .setType("*/*")
        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
      activity.startActivityForResult(intent, PICK_FILES_REQUEST)
    }

    /**
     * A JPEG of a picked PDF's first page, no larger than `maxSide`, on white, made in memory;
     * null when Android can't draw it (it's protected, broken, or not a PDF it can open).
     */
    AsyncFunction("pdfPreviewAsync") { uri: String, maxSide: Int, quality: Int ->
      val jpeg = drawFirstPage(Uri.parse(uri), maxSide, quality) ?: return@AsyncFunction null
      val buffer = ByteBuffer.allocateDirect(jpeg.size).put(jpeg)
      jpeg.fill(0)
      buffer.flip()
      ArrayBuffer(buffer)
    }

    /**
     * Asks Android to delete picked photos from the phone, with its own confirmation that shows
     * each one. Only photos on the phone itself can be: a photo only in a cloud service, or on
     * Android before 11, is left where it is and counted as kept.
     */
    AsyncFunction("deleteAsync") { uris: List<String>, promise: Promise ->
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_NO_ACTIVITY", "Arcafold isn't on screen.", null)
      val onPhone = uris.mapNotNull { mediaUriOf(Uri.parse(it)) }.distinct()
      val kept = uris.size - onPhone.size
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || onPhone.isEmpty()) {
        promise.resolve(mapOf("deleted" to 0, "kept" to uris.size))
        return@AsyncFunction
      }
      val request =
        try {
          MediaStore.createDeleteRequest(resolver, onPhone)
        } catch (error: Exception) {
          throw CodedException("ERR_DELETE", "Android couldn't delete those photos.", error)
        }
      pendingDelete?.let { (waiting, asked) -> waiting.resolve(mapOf("deleted" to 0, "kept" to deleteKept + asked)) }
      pendingDelete = promise to onPhone.size
      deleteKept = kept
      activity.startIntentSenderForResult(request.intentSender, DELETE_REQUEST, null, 0, 0, 0)
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == DELETE_REQUEST) {
        val (promise, asked) = pendingDelete ?: return@OnActivityResult
        pendingDelete = null
        // Android deletes all of them or, if you say no, none.
        val deleted = if (payload.resultCode == Activity.RESULT_OK) asked else 0
        promise.resolve(mapOf("deleted" to deleted, "kept" to deleteKept + asked - deleted))
        return@OnActivityResult
      }
      if (payload.requestCode == PICK_FILES_REQUEST) {
        val promise = pendingFiles ?: return@OnActivityResult
        pendingFiles = null
        val data = payload.data
        if (payload.resultCode != Activity.RESULT_OK || data == null) {
          promise.resolve(emptyList<Map<String, Any>>())
          return@OnActivityResult
        }
        try {
          promise.resolve(urisOf(data).map { describe(it) })
        } catch (error: Exception) {
          promise.reject(CodedException("ERR_PICK", "The files couldn't be read.", error))
        }
        return@OnActivityResult
      }
      if (payload.requestCode != PICK_REQUEST) return@OnActivityResult
      val promise = pending ?: return@OnActivityResult
      pending = null
      val data = payload.data
      if (payload.resultCode != Activity.RESULT_OK || data == null) {
        promise.resolve(emptyList<Map<String, Any>>())
        return@OnActivityResult
      }
      try {
        promise.resolve(urisOf(data).map { describe(it) })
      } catch (error: Exception) {
        promise.reject(CodedException("ERR_PICK", "The photos couldn't be read.", error))
      }
    }

    /** A picked file's size in bytes, as its storage says (0 if it won't say). */
    AsyncFunction("sizeAsync") { uri: String ->
      val parsed = Uri.parse(uri)
      val fromDescriptor =
        try {
          resolver.openFileDescriptor(parsed, "r")?.use { it.statSize } ?: -1L
        } catch (error: Exception) {
          -1L
        }
      (if (fromDescriptor >= 0) fromDescriptor else (describe(parsed)["size"] as Double).toLong()).toDouble()
    }

    /**
     * The bytes of a picked file from `start` up to `end`, read from where it is (a zip export
     * isn't copied anywhere), for reading a zip's directory.
     */
    AsyncFunction("rangeAsync") { uri: String, start: Double, end: Double ->
      val length = (end - start).toLong()
      if (start < 0 || length < 0 || length > MAX_RANGE) {
        throw CodedException("ERR_RANGE", "That part of the file can't be read.", null)
      }
      val bytes = ByteArray(length.toInt())
      openAt(Uri.parse(uri), start.toLong()).use { readFully(it, bytes) }
      val buffer = ByteBuffer.allocateDirect(bytes.size).put(bytes)
      bytes.fill(0)
      buffer.flip()
      ArrayBuffer(buffer)
    }

    /**
     * One file out of a picked zip: its data runs from `start` up to `end`, stored (method 0)
     * or deflated (8). It's undone here, in memory, and checked against its size and CRC-32;
     * anything that doesn't match is turned away as damaged.
     */
    AsyncFunction("unpackAsync") { uri: String, start: Double, end: Double, method: Int, size: Double, crc: Double ->
      val length = (end - start).toLong()
      val expected = size.toLong()
      if (start < 0 || length < 0 || expected < 0 || expected > MAX_ENTRY || (method != 0 && method != 8)) {
        throw CodedException("ERR_ZIP_DAMAGED", "This zip file is damaged.", null)
      }
      val out = ByteArray(expected.toInt())
      openAt(Uri.parse(uri), start.toLong()).use { input ->
        val limited = LimitedInput(input, length)
        if (method == 0) {
          if (length != expected) throw CodedException("ERR_ZIP_DAMAGED", "This zip file is damaged.", null)
          readFully(limited, out)
        } else {
          inflateInto(limited, out)
        }
      }
      val check = CRC32()
      check.update(out)
      if (check.value != crc.toLong()) {
        out.fill(0)
        throw CodedException("ERR_ZIP_DAMAGED", "This zip file is damaged.", null)
      }
      val buffer = ByteBuffer.allocateDirect(out.size).put(out)
      out.fill(0)
      buffer.flip()
      ArrayBuffer(buffer)
    }

    /** The picked photo's own bytes, untouched. */
    AsyncFunction("readAsync") { uri: String ->
      val bytes =
        resolver.openInputStream(Uri.parse(uri))?.use { it.readBytes() }
          ?: throw CodedException("ERR_READ", "That photo couldn't be read.", null)
      val buffer = ByteBuffer.allocateDirect(bytes.size).put(bytes)
      bytes.fill(0)
      buffer.flip()
      ArrayBuffer(buffer)
    }

    /**
     * A JPEG preview no larger than `maxSide`, turned upright, made in memory, with the
     * photo's own width and height (upright too).
     */
    /**
     * A `side` × `side` JPEG of the middle of the picture, turned upright, made in memory: a
     * profile photo, cropped as the web crops one.
     */
    AsyncFunction("squareAsync") { uri: String, side: Int, quality: Int ->
      // Decoded a little larger than needed, so its shorter side still covers `side`.
      val (decoded, _, _) = decodeUpright(Uri.parse(uri), side * 4)
      val crop = minOf(decoded.width, decoded.height)
      val left = (decoded.width - crop) / 2
      val top = (decoded.height - crop) / 2
      val out = minOf(side, crop)
      val square = Bitmap.createBitmap(decoded, left, top, crop, crop)
      val scaled = Bitmap.createScaledBitmap(square, out, out, true)
      if (square !== decoded) square.recycle()
      decoded.recycle()
      val bytes = ByteArrayOutputStream()
      scaled.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), bytes)
      scaled.recycle()
      val jpeg = bytes.toByteArray()
      val buffer = ByteBuffer.allocateDirect(jpeg.size).put(jpeg)
      jpeg.fill(0)
      buffer.flip()
      ArrayBuffer(buffer)
    }

    AsyncFunction("previewAsync") { uri: String, maxSide: Int, quality: Int ->
      val (bitmap, width, height) = decodeUpright(Uri.parse(uri), maxSide)
      val out = ByteArrayOutputStream()
      bitmap.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), out)
      bitmap.recycle()
      val jpeg = out.toByteArray()
      val buffer = ByteBuffer.allocateDirect(jpeg.size).put(jpeg)
      jpeg.fill(0)
      buffer.flip()
      mapOf("thumb" to ArrayBuffer(buffer), "width" to width, "height" to height)
    }
  }

  /**
   * A picked file, ready to read from `start`: it seeks where the storage allows (a file on
   * the phone) and otherwise reads up to there (slow, but it works for any provider).
   */
  private fun openAt(uri: Uri, start: Long): InputStream {
    try {
      val descriptor = resolver.openFileDescriptor(uri, "r")
      if (descriptor != null) {
        val input = ParcelFileDescriptor.AutoCloseInputStream(descriptor)
        try {
          input.channel.position(start)
          return input
        } catch (error: Exception) {
          input.close()
        }
      }
    } catch (error: Exception) {
      // Not a seekable file: read up to `start` instead.
    }
    val input =
      resolver.openInputStream(uri)
        ?: throw CodedException("ERR_READ", "That file couldn't be read.", null)
    var left = start
    val skipBuffer = ByteArray(64 * 1024)
    while (left > 0) {
      val skipped = input.skip(left)
      if (skipped > 0) {
        left -= skipped
        continue
      }
      val read = input.read(skipBuffer, 0, minOf(skipBuffer.size.toLong(), left).toInt())
      if (read < 0) {
        input.close()
        throw CodedException("ERR_ZIP_DAMAGED", "This zip file is damaged.", null)
      }
      left -= read
    }
    return input
  }

  private fun readFully(input: InputStream, into: ByteArray) {
    var at = 0
    while (at < into.size) {
      val read = input.read(into, at, into.size - at)
      if (read < 0) throw CodedException("ERR_ZIP_DAMAGED", "This zip file is damaged.", null)
      at += read
    }
  }

  /** Undoes raw deflate into `out`, which must come out exactly full, and no more. */
  private fun inflateInto(input: InputStream, out: ByteArray) {
    val damaged = { CodedException("ERR_ZIP_DAMAGED", "This zip file is damaged.", null) }
    val inflater = Inflater(true)
    val chunk = ByteArray(64 * 1024)
    var at = 0
    var ended = false
    try {
      while (!inflater.finished()) {
        if (inflater.needsInput()) {
          if (ended) break
          val read = input.read(chunk)
          if (read < 0) {
            // Raw deflate may want one byte past the data: a spare byte stands in for it.
            ended = true
            inflater.setInput(ByteArray(1))
          } else {
            inflater.setInput(chunk, 0, read)
          }
          continue
        }
        if (inflater.needsDictionary()) break
        if (at == out.size) {
          // Anything past the stated size means the zip says the wrong size.
          if (inflater.inflate(ByteArray(1)) > 0) throw damaged()
          continue
        }
        at += inflater.inflate(out, at, out.size - at)
      }
      if (!inflater.finished() || at != out.size) throw damaged()
    } catch (error: DataFormatException) {
      throw CodedException("ERR_ZIP_DAMAGED", "This zip file is damaged.", error)
    } finally {
      inflater.end()
    }
  }

  /** Opens Android's photo picker, for many photos or for one. */
  private fun openPicker(promise: Promise, many: Boolean) {
    val activity = appContext.currentActivity
      ?: throw CodedException("ERR_NO_ACTIVITY", "Arcafold isn't on screen.", null)
    pending?.resolve(emptyList<Map<String, Any>>())
    pending = promise
    val intent =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*").apply {
          if (many) putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, minOf(PICK_MAX, MediaStore.getPickImagesMaxLimit()))
        }
      } else {
        Intent(Intent.ACTION_OPEN_DOCUMENT)
          .addCategory(Intent.CATEGORY_OPENABLE)
          .setType("image/*")
          .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many)
      }
    activity.startActivityForResult(intent, PICK_REQUEST)
  }

  /**
   * The phone's own entry for a picked photo, which Android can delete: the photo picker's
   * local items carry the same id, and an older picker's documents map across. Null for a
   * photo that isn't on the phone (a cloud service's) or can't be matched.
   */
  private fun mediaUriOf(uri: Uri): Uri? {
    if (uri.authority == MediaStore.AUTHORITY) {
      val segments = uri.pathSegments
      if (segments.firstOrNull() == "picker") {
        if (segments.size < 2 || segments[segments.size - 2] != "media") return null
        if (!segments.contains(PICKER_AUTHORITY)) return null
        val id = segments.last().toLongOrNull() ?: return null
        return ContentUris.withAppendedId(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL), id)
      }
      return if (segments.contains("images") && segments.last().toLongOrNull() != null) uri else null
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && DocumentsContract.isDocumentUri(appContext.reactContext, uri)) {
      return try {
        MediaStore.getMediaUri(appContext.reactContext ?: return null, uri)
      } catch (error: Exception) {
        null
      }
    }
    return null
  }

  private fun urisOf(data: Intent): List<Uri> {
    val clip: ClipData? = data.clipData
    if (clip != null) return (0 until clip.itemCount).map { clip.getItemAt(it).uri }
    return listOfNotNull(data.data)
  }

  private fun describe(uri: Uri): Map<String, Any> {
    var name = "photo"
    var size = 0L
    var modified = 0L
    // Only documents say when they were last changed; asking anything else for it may fail.
    val columns =
      if (DocumentsContract.isDocumentUri(appContext.reactContext, uri)) {
        arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED)
      } else {
        arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
      }
    resolver.query(uri, columns, null, null, null)
      ?.use { cursor ->
        if (cursor.moveToFirst()) {
          val nameAt = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          val sizeAt = cursor.getColumnIndex(OpenableColumns.SIZE)
          val modifiedAt = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
          if (nameAt >= 0 && !cursor.isNull(nameAt)) name = cursor.getString(nameAt)
          if (sizeAt >= 0 && !cursor.isNull(sizeAt)) size = cursor.getLong(sizeAt)
          if (modifiedAt >= 0 && !cursor.isNull(modifiedAt)) modified = cursor.getLong(modifiedAt)
        }
      }
    return mapOf(
      "uri" to uri.toString(),
      "name" to name,
      "type" to (resolver.getType(uri) ?: "application/octet-stream"),
      "size" to size.toDouble(),
      "modified" to modified.toDouble(),
    )
  }

  private fun drawFirstPage(uri: Uri, maxSide: Int, quality: Int): ByteArray? {
    return try {
      val descriptor = resolver.openFileDescriptor(uri, "r") ?: return null
      PdfRenderer(descriptor).use { renderer ->
        if (renderer.pageCount < 1) return null
        renderer.openPage(0).use { page ->
          val longest = maxOf(page.width, page.height).coerceAtLeast(1)
          val scale = maxSide.toFloat() / longest
          val width = (page.width * scale).toInt().coerceAtLeast(1)
          val height = (page.height * scale).toInt().coerceAtLeast(1)
          val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
          // Pages are drawn transparent; a JPEG would turn that black.
          bitmap.eraseColor(Color.WHITE)
          page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          val out = ByteArrayOutputStream()
          bitmap.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), out)
          bitmap.recycle()
          out.toByteArray()
        }
      }
    } catch (error: Exception) {
      null
    }
  }

  /** The picture at most `maxSide` on its longer side, upright, and the photo's full size. */
  private fun decodeUpright(uri: Uri, maxSide: Int): Triple<Bitmap, Int, Int> {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      var longest = 0
      var shortest = 0
      val bitmap =
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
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
      // The decoder turns the picture upright; the photo's size follows the same way round.
      val wide = bitmap.width >= bitmap.height
      return Triple(bitmap, if (wide) longest else shortest, if (wide) shortest else longest)
    }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
    val decoded =
      resolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
      } ?: throw CodedException("ERR_DECODE", "That photo couldn't be read.", null)
    val degrees =
      resolver.openInputStream(uri)?.use {
        when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
          ExifInterface.ORIENTATION_ROTATE_90 -> 90f
          ExifInterface.ORIENTATION_ROTATE_180 -> 180f
          ExifInterface.ORIENTATION_ROTATE_270 -> 270f
          else -> 0f
        }
      } ?: 0f
    val sideways = degrees == 90f || degrees == 270f
    val width = if (sideways) bounds.outHeight else bounds.outWidth
    val height = if (sideways) bounds.outWidth else bounds.outHeight
    var bitmap = decoded
    if (degrees != 0f) {
      bitmap = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, Matrix().apply { postRotate(degrees) }, true)
      if (bitmap !== decoded) decoded.recycle()
    }
    val longest = maxOf(bitmap.width, bitmap.height)
    if (longest > maxSide) {
      val scale = maxSide.toFloat() / longest
      val turned = bitmap
      bitmap = Bitmap.createScaledBitmap(turned, maxOf(1, (turned.width * scale).toInt()), maxOf(1, (turned.height * scale).toInt()), true)
      if (bitmap !== turned) turned.recycle()
    }
    return Triple(bitmap, width, height)
  }
}
