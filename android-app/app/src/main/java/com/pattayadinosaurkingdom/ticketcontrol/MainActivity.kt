package com.pattayadinosaurkingdom.ticketcontrol

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.ContentValues
import android.content.ClipData
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import java.io.File
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.os.Environment
import android.view.Gravity
import android.view.View
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.SafeBrowsingResponse
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.setPadding

class MainActivity : ComponentActivity() {
    companion object {
        private const val HOME_URL = "https://pattaya-dinosaur-ticket-control.vercel.app/"
        private const val PRODUCTION_HOST = "pattaya-dinosaur-ticket-control.vercel.app"
        private const val NAVY = 0xFF07172B.toInt()
        private const val GOLD = 0xFFF3C65E.toInt()
    }

    private lateinit var root: FrameLayout
    private lateinit var webView: WebView
    private lateinit var progress: ProgressBar
    private lateinit var offlinePanel: LinearLayout
    private var filePathCallback: android.webkit.ValueCallback<Array<Uri>>? = null

    inner class ReportBridge {
        @JavascriptInterface
        fun saveReport(base64: String, filename: String, mimeType: String) {
            runOnUiThread {
                try {
                    val bytes = Base64.decode(base64, Base64.DEFAULT)
                    writeReportToDownloads(bytes, filename, mimeType)
                    Toast.makeText(this@MainActivity, "Report saved to Downloads.", Toast.LENGTH_LONG).show()
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "Could not save report: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }

        @JavascriptInterface
        fun reportError(message: String) {
            runOnUiThread {
                Toast.makeText(this@MainActivity, message, Toast.LENGTH_LONG).show()
            }
        }

        @JavascriptInterface
        fun shareReport(base64: String, filename: String, mimeType: String, title: String) {
            runOnUiThread {
                try {
                    val bytes = Base64.decode(base64, Base64.DEFAULT)
                    val uri = writeReportToDownloads(bytes, filename, mimeType)
                    val safeMime = mimeType.takeIf { it.contains("/") } ?: "image/png"
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = safeMime
                        putExtra(Intent.EXTRA_STREAM, uri)
                        putExtra(Intent.EXTRA_TITLE, title)
                        clipData = ClipData.newUri(contentResolver, title, uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(Intent.createChooser(intent, title))
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "Could not share report: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun writeReportToDownloads(bytes: ByteArray, filename: String, mimeType: String): Uri {
        val safeName = filename.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .ifBlank { "ticket-report.png" }
        val safeMime = mimeType.takeIf { it.contains("/") } ?: "image/png"

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                put(MediaStore.Downloads.MIME_TYPE, safeMime)
                put(
                    MediaStore.Downloads.RELATIVE_PATH,
                    Environment.DIRECTORY_DOWNLOADS + "/Pattaya Dinosaur Kingdom"
                )
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("Could not create the report in Downloads")
            try {
                contentResolver.openOutputStream(uri, "w")?.use { it.write(bytes) }
                    ?: throw IllegalStateException("Could not write the report image")
                val ready = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                contentResolver.update(uri, ready, null, null)
                return uri
            } catch (error: Exception) {
                contentResolver.delete(uri, null, null)
                throw error
            }
        }

        // Older Android versions share through the app's private cache directory.
        val reportDir = File(cacheDir, "reports").apply { mkdirs() }
        val reportFile = File(reportDir, safeName)
        reportFile.writeBytes(bytes)
        return FileProvider.getUriForFile(
            this,
            "${packageName}.fileprovider",
            reportFile
        )
    }

    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val callback = filePathCallback
        filePathCallback = null
        val selected = if (result.resultCode == RESULT_OK) {
            WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        } else null
        callback?.onReceiveValue(selected)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = NAVY
        window.navigationBarColor = NAVY
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)

        root = FrameLayout(this)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        webView = WebView(this)
        webView.addJavascriptInterface(ReportBridge(), "PDKAndroid")
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            progressTintList = android.content.res.ColorStateList.valueOf(GOLD)
            indeterminateTintList = android.content.res.ColorStateList.valueOf(GOLD)
            max = 100
        }
        offlinePanel = createOfflinePanel()

        root.addView(webView, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))
        root.addView(progress, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            dp(3),
            Gravity.TOP
        ))
        root.addView(offlinePanel, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))
        offlinePanel.visibility = View.GONE
        setContentView(root)

        configureWebView()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (::webView.isInitialized && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            loadHome()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.setBackgroundColor(NAVY)
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.isVerticalScrollBarEnabled = false

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            loadsImagesAutomatically = true
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = true
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) safeBrowsingEnabled = true
            userAgentString = userAgentString + " PDKAndroidApp/1.0"
        }

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, false)
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.scheme == "https" && uri.host == PRODUCTION_HOST) return false
                if (uri.scheme == "http" || uri.scheme == "https" ||
                    uri.scheme == "tel" || uri.scheme == "mailto" ||
                    uri.scheme == "sms" || uri.scheme == "geo") {
                    openExternal(uri)
                    return true
                }
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                offlinePanel.visibility = View.GONE
                progress.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView, url: String) {
                progress.visibility = View.GONE
                offlinePanel.visibility = View.GONE
                installReportBridge()
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                if (request.isForMainFrame) showOffline()
            }

            override fun onSafeBrowsingHit(
                view: WebView,
                request: WebResourceRequest,
                threatType: Int,
                callback: SafeBrowsingResponse
            ) {
                callback.backToSafety(true)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, newProgress: Int) {
                progress.progress = newProgress
                progress.visibility = if (newProgress >= 100) View.GONE else View.VISIBLE
            }

            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: android.webkit.ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                return try {
                    filePicker.launch(fileChooserParams.createIntent())
                    true
                } catch (_: ActivityNotFoundException) {
                    this@MainActivity.filePathCallback = null
                    filePathCallback.onReceiveValue(null)
                    Toast.makeText(this@MainActivity, "No file picker is available.", Toast.LENGTH_SHORT).show()
                    false
                }
            }
        }

        webView.setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            enqueueDownload(url, userAgent, contentDisposition, mimeType)
        })
    }


    private fun installReportBridge() {
        val script = """
            (function() {
              if (window.__pdkReportBridgeInstalled) return;
              window.__pdkReportBridgeInstalled = true;
              function toBase64(blob) {
                return blob.arrayBuffer().then(function(buffer) {
                  var bytes = new Uint8Array(buffer), binary = '', chunk = 0x8000;
                  for (var i = 0; i < bytes.length; i += chunk) {
                    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
                  }
                  return btoa(binary);
                });
              }
              window.__pdkNativeReportSave = function(blob, filename) {
                if (!window.PDKAndroid || !blob) return Promise.reject(new Error('Android report bridge is unavailable.'));
                return toBase64(blob).then(function(data) {
                  window.PDKAndroid.saveReport(data, filename || 'ticket-report.png', blob.type || 'image/png');
                  return true;
                });
              };
              window.__pdkNativeReportShare = function(file, title) {
                if (!window.PDKAndroid || !file) return Promise.reject(new Error('Android report bridge is unavailable.'));
                return toBase64(file).then(function(data) {
                  window.PDKAndroid.shareReport(data, file.name || 'ticket-report.png', file.type || 'image/png', title || 'Ticket Report');
                  return true;
                });
              };
              document.addEventListener('click', function(event) {
                var a = event.target && event.target.closest ? event.target.closest('a[download]') : null;
                if (!a || !a.href || a.href.indexOf('blob:') !== 0 || !window.PDKAndroid) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                fetch(a.href).then(function(response) { return response.blob(); })
                  .then(function(blob) { return toBase64(blob).then(function(data) {
                    window.PDKAndroid.saveReport(data, a.download || 'ticket-report.png', blob.type || 'image/png');
                  }); })
                  .catch(function(error) { alert('Could not save report: ' + error.message); });
              }, true);
              try {
                Object.defineProperty(navigator, 'canShare', { configurable: true, value: function(data) {
                  return !!(data && data.files && data.files.length === 1);
                }});
                Object.defineProperty(navigator, 'share', { configurable: true, value: function(data) {
                  if (!data || !data.files || data.files.length !== 1) return Promise.reject(new Error('Only one report image can be shared at a time.'));
                  return window.__pdkNativeReportShare(data.files[0], data.title || 'Ticket Report');
                }});
              } catch (e) { console.warn('Native report sharing setup failed', e); }
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    private fun createOfflinePanel(): LinearLayout {
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(28))
            setBackgroundColor(NAVY)
        }
        panel.addView(TextView(this).apply {
            text = getString(R.string.offline_title)
            textSize = 22f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        })
        panel.addView(TextView(this).apply {
            text = getString(R.string.offline_message)
            textSize = 15f
            setTextColor(0xFFCBD5E1.toInt())
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(12), dp(8), dp(20))
        })
        panel.addView(Button(this).apply {
            text = getString(R.string.retry)
            setTextColor(NAVY)
            setBackgroundColor(GOLD)
            setOnClickListener { loadHome() }
        })
        return panel
    }

    private fun loadHome() {
        offlinePanel.visibility = View.GONE
        if (!hasNetwork()) {
            showOffline()
            return
        }
        webView.loadUrl(HOME_URL)
    }

    private fun showOffline() {
        progress.visibility = View.GONE
        offlinePanel.visibility = View.VISIBLE
    }

    private fun hasNetwork(): Boolean {
        val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = manager.activeNetwork ?: return false
        val capabilities = manager.getNetworkCapabilities(network) ?: return false
        return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun openExternal(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No app can open this link.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun enqueueDownload(url: String, userAgent: String, disposition: String, mimeType: String) {
        // Android DownloadManager cannot download blob: URLs. Resolve the blob inside
        // the WebView and pass its bytes through the native bridge instead.
        if (url.startsWith("blob:")) {
            val safeUrl = org.json.JSONObject.quote(url)
            val fallbackName = URLUtil.guessFileName(url, disposition, mimeType)
                .takeIf { it.isNotBlank() && it != "downloadfile" } ?: "ticket-report.png"
            val safeName = org.json.JSONObject.quote(fallbackName)
            val safeMime = org.json.JSONObject.quote(mimeType.ifBlank { "image/png" })
            val script = """
                (function() {
                  fetch($safeUrl).then(function(r) {
                    if (!r.ok) throw new Error('Could not read report image');
                    return r.blob();
                  }).then(function(blob) {
                    return blob.arrayBuffer().then(function(buffer) {
                      var bytes = new Uint8Array(buffer), binary = '', chunk = 0x8000;
                      for (var i = 0; i < bytes.length; i += chunk) {
                        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
                      }
                      window.PDKAndroid.saveReport(btoa(binary), $safeName, blob.type || $safeMime);
                    });
                  }).catch(function(error) {
                    window.PDKAndroid.reportError('Unable to save report: ' + error.message);
                  });
                })();
            """.trimIndent()
            runOnUiThread { webView.evaluateJavascript(script, null) }
            return
        }
        try {
            val request = DownloadManager.Request(Uri.parse(url))
                .setMimeType(mimeType)
                .addRequestHeader("User-Agent", userAgent)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    URLUtil.guessFileName(url, disposition, mimeType)
                )
            CookieManager.getInstance().getCookie(url)?.let { request.addRequestHeader("Cookie", it) }
            (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
            Toast.makeText(this, "Download started.", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(this, "Unable to download this file: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        root.removeView(webView)
        webView.stopLoading()
        webView.destroy()
        super.onDestroy()
    }
}
