package com.arcafold.securescreen

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Guards Arcafold's window as it is created, before anything is drawn:
 * - FLAG_SECURE: screenshots and screen recordings come out black, and the app switcher shows
 *   a blank card instead of photos.
 * - Other apps' floating windows are hidden while Arcafold is on screen (Android 12+), and on
 *   older Android a touch that came through someone else's window is ignored, so an app
 *   drawing over Arcafold can't trick a tap onto Delete or Share.
 * - What's on screen (recovery words, names, album titles) is readable only by accessibility
 *   services that are real accessibility tools, such as TalkBack (Android 14+).
 */
class SecureScreenPackage : Package {
  override fun createReactActivityLifecycleListeners(
    activityContext: Context
  ): List<ReactActivityLifecycleListener> = listOf(SecureScreenListener())
}

private class SecureScreenListener : ReactActivityLifecycleListener {
  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    val window = activity.window
    window.setFlags(
      WindowManager.LayoutParams.FLAG_SECURE,
      WindowManager.LayoutParams.FLAG_SECURE
    )
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      window.setHideOverlayWindows(true)
    } else {
      window.decorView.filterTouchesWhenObscured = true
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      window.decorView.setAccessibilityDataSensitive(View.ACCESSIBILITY_DATA_SENSITIVE_YES)
    }
  }
}
