package com.arcafold.googlephotos

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Scope
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val AUTHORIZE_REQUEST = 0xA5E0
/** The one scope asked for: photos the person picks in Google Photos, read only. */
private const val PICKER_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly"

/**
 * Connecting Google Photos with Google's own Android sign-in sheet (the Authorization API in
 * Google Play services): it asks for the Photos Picker's one scope and hands back an access
 * token, which lives only in JavaScript memory until the import revokes it. Google matches
 * this app to its Google Cloud client by package name and signing certificate, so no client
 * id or secret is in the app. Arcafold's server never sees the token.
 */
class GooglePhotosModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("ArcafoldGooglePhotos")

    /** Resolves with an access token, or rejects with ERR_CANCELLED, ERR_NOT_SET_UP or ERR_AUTH. */
    AsyncFunction("authorizeAsync") { promise: Promise ->
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_NO_ACTIVITY", "Arcafold isn't on screen.", null)
      pending?.reject(CodedException("ERR_CANCELLED", "Cancelled.", null))
      pending = promise
      val request = AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(PICKER_SCOPE))).build()
      Identity.getAuthorizationClient(activity)
        .authorize(request)
        .addOnSuccessListener { result ->
          if (result.hasResolution()) {
            val intent = result.pendingIntent
            if (intent == null) {
              finish { it.reject(CodedException("ERR_AUTH", "Google sign-in didn't work.", null)) }
              return@addOnSuccessListener
            }
            try {
              activity.startIntentSenderForResult(intent.intentSender, AUTHORIZE_REQUEST, null, 0, 0, 0)
            } catch (error: Exception) {
              finish { it.reject(CodedException("ERR_AUTH", "Google sign-in didn't work.", error)) }
            }
          } else {
            deliver(result)
          }
        }
        .addOnFailureListener { error -> finish { it.reject(failure(error)) } }
    }

    /**
     * Opens Google Photos' picker page: the Google Photos app takes it where it's installed,
     * a browser otherwise. Resolves once it has opened.
     */
    AsyncFunction("openPickerAsync") { uri: String ->
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_NO_ACTIVITY", "Arcafold isn't on screen.", null)
      val parsed = Uri.parse(uri)
      if (parsed.scheme != "https") throw CodedException("ERR_OPEN", "That isn't a Google Photos page.", null)
      try {
        activity.startActivity(Intent(Intent.ACTION_VIEW, parsed))
      } catch (error: ActivityNotFoundException) {
        throw CodedException("ERR_OPEN", "Google Photos couldn't be opened.", error)
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != AUTHORIZE_REQUEST) return@OnActivityResult
      if (payload.resultCode != Activity.RESULT_OK || payload.data == null) {
        finish { it.reject(CodedException("ERR_CANCELLED", "Google Photos wasn't connected.", null)) }
        return@OnActivityResult
      }
      val activity = appContext.currentActivity ?: return@OnActivityResult
      try {
        deliver(Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(payload.data))
      } catch (error: Exception) {
        finish { it.reject(failure(error)) }
      }
    }
  }

  private fun deliver(result: AuthorizationResult) {
    val token = result.accessToken
    finish {
      if (token != null && result.grantedScopes.contains(PICKER_SCOPE)) it.resolve(token)
      else it.reject(CodedException("ERR_CANCELLED", "Google Photos wasn't connected.", null))
    }
  }

  private fun finish(outcome: (Promise) -> Unit) {
    val promise = pending ?: return
    pending = null
    outcome(promise)
  }

  /** Google's failure as one of this module's codes: not set up (a developer error) or other. */
  private fun failure(error: Exception): CodedException {
    val status = (error as? ApiException)?.statusCode
    return when (status) {
      CommonStatusCodes.DEVELOPER_ERROR ->
        CodedException("ERR_NOT_SET_UP", "Google Photos isn't set up for this build of Arcafold yet.", error)
      CommonStatusCodes.CANCELED -> CodedException("ERR_CANCELLED", "Google Photos wasn't connected.", error)
      CommonStatusCodes.NETWORK_ERROR ->
        CodedException("ERR_AUTH", "Google couldn't be reached. Check your connection and try again.", error)
      else -> CodedException("ERR_AUTH", "Google sign-in didn't work. Try again.", error)
    }
  }
}
