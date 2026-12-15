package uz.sirdaryo.yuridiktexnikumi;

import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Hardware Back Button: navigate back inside SPA/WebView, or confirm exit on home screen
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){ return window.__sytGoBack ? Boolean(window.__sytGoBack()) : false; })()",
                    result -> {
                        if ("true".equals(result)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            new AlertDialog.Builder(MainActivity.this)
                                .setTitle("Ilovadan chiqish")
                                .setMessage("Haqiqatan ham ilovadan chiqmoqchimisiz?")
                                .setPositiveButton("Ha, chiqish", (dialog, which) -> finish())
                                .setNegativeButton("Yo‘q", null)
                                .show();
                        }
                    }
                );
            }
        });
    }

    @Override
    public void onStart() {
        super.onStart();
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;

        webView.addJavascriptInterface(new SytDownloadBridge(), "SytDownloadBridge");
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                String url,
                String userAgent,
                String contentDisposition,
                String mimeType,
                long contentLength
            ) {
                String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                if (url.startsWith("data:")) {
                    saveDataUrl(url, fileName, mimeType);
                    return;
                }
                if (url.startsWith("blob:")) {
                    String safeUrl = url.replace("'", "\\'");
                    String safeName = fileName.replace("'", "\\'");
                    String js =
                        "(function(){" +
                        "fetch('" + safeUrl + "')" +
                        ".then(function(r){ return r.blob(); })" +
                        ".then(function(b){" +
                        "  var reader = new FileReader();" +
                        "  reader.onloadend = function(){ window.SytDownloadBridge.saveBase64File(reader.result, '" + safeName + "', b.type || 'application/octet-stream'); };" +
                        "  reader.readAsDataURL(b);" +
                        "});" +
                        "})();";
                    webView.evaluateJavascript(js, null);
                    return;
                }

                try {
                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    request.setMimeType(mimeType);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null) {
                        request.addRequestHeader("cookie", cookies);
                    }
                    if (userAgent != null) {
                        request.addRequestHeader("User-Agent", userAgent);
                    }
                    request.setDescription("Fayl yuklab olinmoqda...");
                    request.setTitle(fileName);
                    request.setNotificationVisibility(
                        DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                    );
                    request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(request);
                        Toast.makeText(MainActivity.this, "Yuklab olinmoqda: " + fileName, Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Yuklab olishda xatolik yuz berdi", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    private void saveDataUrl(String dataUrl, String fileName, String mimeType) {
        try {
            int commaIdx = dataUrl.indexOf(',');
            if (commaIdx < 0) return;
            String header = dataUrl.substring(0, commaIdx);
            String payload = dataUrl.substring(commaIdx + 1);
            String resolvedMime = mimeType;
            if (header.contains(":") && header.contains(";")) {
                resolvedMime = header.substring(header.indexOf(':') + 1, header.indexOf(';'));
            }
            byte[] bytes = Base64.decode(payload, Base64.DEFAULT);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, resolvedMime != null ? resolvedMime : "application/octet-stream");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                ContentResolver resolver = getContentResolver();
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out != null) out.write(bytes);
                    }
                }
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File outFile = new File(dir, fileName);
                try (FileOutputStream out = new FileOutputStream(outFile)) {
                    out.write(bytes);
                }
            }

            runOnUiThread(() ->
                Toast.makeText(MainActivity.this, "Yuklandi (Downloads): " + fileName, Toast.LENGTH_SHORT).show()
            );
        } catch (Exception e) {
            runOnUiThread(() ->
                Toast.makeText(MainActivity.this, "Faylni saqlashda xatolik", Toast.LENGTH_SHORT).show()
            );
        }
    }

    public class SytDownloadBridge {
        @JavascriptInterface
        public void saveBase64File(String dataUrl, String fileName, String mimeType) {
            saveDataUrl(dataUrl, fileName, mimeType);
        }
    }
}
