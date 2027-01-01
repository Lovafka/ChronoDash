package com.example

import android.annotation.SuppressLint
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : ComponentActivity() {

  private var gameWebView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
    enableEdgeToEdge()
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    hideSystemBars()

    setContent {
      BackHandler {
        gameWebView?.evaluateJavascript(
          "if (window.PulseGame && window.PulseGame.getGameState) { " +
            "var s = window.PulseGame.getGameState(); " +
            "if (s === 'play') window.PulseGame.setPaused(true); " +
            "else if (s === 'pause') window.PulseGame.setPaused(false); " +
          "}",
          null
        )
      }

      GameWebViewHost(
        onWebViewCreated = { webView -> gameWebView = webView }
      )
    }
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      hideSystemBars()
    }
  }

  override fun onPause() {
    super.onPause()
    gameWebView?.let { wv ->
      wv.evaluateJavascript(
        "if (window.PulseGame && window.PulseGame.setPaused) window.PulseGame.setPaused(true);",
        null
      )
      wv.onPause()
    }
  }

  override fun onResume() {
    super.onResume()
    hideSystemBars()
    gameWebView?.onResume()
  }

  override fun onDestroy() {
    gameWebView?.destroy()
    gameWebView = null
    super.onDestroy()
  }

  private fun hideSystemBars() {
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    controller.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    controller.hide(WindowInsetsCompat.Type.systemBars())
  }
}

@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
@Composable
private fun GameWebViewHost(
  onWebViewCreated: (WebView) -> Unit
) {
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(ComposeColor(0xFF0F1B2B))
  ) {
    AndroidView(
      modifier = Modifier.fillMaxSize(),
      factory = { context ->
        WebView(context).apply {
          setBackgroundColor(Color.parseColor("#0F1B2B"))
          setLayerType(View.LAYER_TYPE_HARDWARE, null)
          isVerticalScrollBarEnabled = false
          isHorizontalScrollBarEnabled = false
          overScrollMode = View.OVER_SCROLL_NEVER

          // Отключаем системное выделение текста и контекстное меню при долгом нажатии
          isLongClickable = false
          isHapticFeedbackEnabled = false
          setOnLongClickListener { true }

          settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
          }

          webChromeClient = WebChromeClient()
          webViewClient = WebViewClient()

          // Очищаем кэш старых ассетов после обновления APK, не затрагивая localStorage
          clearCache(true)
          loadUrl("file:///android_asset/www/index.html?v=${Uri.encode(BuildConfig.VERSION_NAME)}")
          onWebViewCreated(this)
        }
      }
    )
  }
}
