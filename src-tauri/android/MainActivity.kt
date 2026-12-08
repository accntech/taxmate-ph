package ph.taxmate.desktop

import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray

class MainActivity : TauriActivity() {
  private var barColors: Pair<Int, Int>? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    val content = findViewById<View>(android.R.id.content)
    // Apply this after Android creates the decor and reads the window theme.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      window.isNavigationBarContrastEnforced = false
    }

    val safeArea = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(safeArea)
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      paintBarBackgrounds(view)

      // The content view handles the safe area. Keep forwarding keyboard insets.
      WindowInsetsCompat.Builder(insets)
        .setInsets(safeArea, Insets.NONE)
        .build()
    }
    ViewCompat.requestApplyInsets(content)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return

    // This channel only accepts colors from the app's own top-level page.
    WebViewCompat.addWebMessageListener(
      webView,
      "taxMateSystemBars",
      setOf("http://tauri.localhost", "https://tauri.localhost", "http://localhost:1420", "http://10.0.2.2:1420")
    ) { _, message, _, isMainFrame, _ ->
      if (!isMainFrame) return@addWebMessageListener
      val colors = runCatching { JSONArray(message.data ?: "") }.getOrNull() ?: return@addWebMessageListener
      val top = colors.optInt(0, -1)
      val bottom = colors.optInt(1, -1)
      if (top !in 0..0xffffff || bottom !in 0..0xffffff) return@addWebMessageListener

      barColors = Pair(Color.BLACK or top, Color.BLACK or bottom)
      paintBarBackgrounds(findViewById(android.R.id.content))
      val controller = WindowCompat.getInsetsController(window, window.decorView)
      val light = colors.optBoolean(2)
      controller.isAppearanceLightStatusBars = light
      controller.isAppearanceLightNavigationBars = light
    }
  }

  private fun paintBarBackgrounds(content: View) {
    val (top, bottom) = barColors ?: return
    content.background = LayerDrawable(arrayOf(ColorDrawable(top), ColorDrawable(bottom))).apply {
      setLayerHeight(1, content.paddingBottom)
      setLayerGravity(1, Gravity.BOTTOM or Gravity.FILL_HORIZONTAL)
    }
  }
}
