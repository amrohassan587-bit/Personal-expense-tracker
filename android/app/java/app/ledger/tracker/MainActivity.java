package app.ledger.tracker;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Thin native shell around the packaged web build.
 *
 * The single-page app in assets/www is served from a synthetic https origin so
 * localStorage, the dark-mode media query and the viewport behave exactly as they
 * do on the website, while nothing ever leaves the device.
 */
public class MainActivity extends Activity {

    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + APP_HOST + "/index.html";
    private static final int REQUEST_PICK_FILE = 1001;

    private WebView web;
    private ValueCallback<Uri[]> pendingFileCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setBackgroundColor(getColor(R.color.window_bg));

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(true);

        web.addJavascriptInterface(new Bridge(), "LedgerAndroid");
        web.setWebViewClient(new AppClient());
        web.setWebChromeClient(new AppChromeClient());

        setContentView(web);

        if (savedInstanceState == null) {
            web.loadUrl(START_URL);
            handleShareIntent(getIntent());
        } else {
            web.restoreState(savedInstanceState);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    /**
     * Share Target: text shared from another app (a payment SMS, a receipt) opens
     * the editor pre-filled with the note and, when one is found, the amount.
     */
    private void handleShareIntent(Intent intent) {
        if (web == null || intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
            return;
        }
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        StringBuilder payload = new StringBuilder();
        if (subject != null) payload.append(subject).append('\n');
        if (text != null) payload.append(text);
        String shared = payload.toString().trim();
        if (shared.isEmpty()) return;
        if (shared.length() > 280) shared = shared.substring(0, 280);
        try {
            String url = START_URL + "?new=1&share=" + java.net.URLEncoder.encode(shared, "UTF-8");
            web.loadUrl(url);
        } catch (Exception ignored) {
            // Keep the normal start page if the share text cannot be encoded.
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    /** Serves the bundled build and keeps external links out of the app. */
    private final class AppClient extends WebViewClient {

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (url == null || !APP_HOST.equals(url.getHost())) {
                return null;
            }
            String path = Uri.decode(url.getPath() == null ? "/" : url.getPath());
            if (path.isEmpty() || path.equals("/")) {
                path = "/index.html";
            }
            try {
                InputStream stream = getAssets().open("www" + path);
                WebResourceResponse response = new WebResourceResponse(
                        mimeTypeFor(path), isText(path) ? "utf-8" : null, stream);
                Map<String, String> headers = new HashMap<>();
                // The shell ships its own copy of the build, so never revalidate.
                headers.put("Cache-Control", "no-store");
                response.setResponseHeaders(headers);
                return response;
            } catch (IOException missing) {
                return null;
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (url != null && APP_HOST.equals(url.getHost())) {
                return false;
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, url));
            } catch (Exception ignored) {
                // No app can open the link; keep the user where they were.
            }
            return true;
        }
    }

    /** Handles the hidden <input type="file"> used by Settings → Import backup. */
    private final class AppChromeClient extends WebChromeClient {

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (pendingFileCallback != null) {
                pendingFileCallback.onReceiveValue(null);
            }
            pendingFileCallback = callback;

            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            try {
                startActivityForResult(Intent.createChooser(intent, "Choose a backup"), REQUEST_PICK_FILE);
                return true;
            } catch (Exception noPicker) {
                pendingFileCallback = null;
                return false;
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQUEST_PICK_FILE) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null && data.getData() != null) {
            result = new Uri[] { data.getData() };
        }
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(result);
            pendingFileCallback = null;
        }
    }

    /** Receives JSON and CSV exports and writes them to the device Downloads folder. */
    private final class Bridge {

        @JavascriptInterface
        public void saveFile(final String name, final String mime, final String base64) {
            final byte[] bytes;
            try {
                bytes = Base64.decode(base64, Base64.DEFAULT);
            } catch (IllegalArgumentException badData) {
                toast("Could not save " + name);
                return;
            }
            runOnUiThread(() -> writeToDownloads(name, mime, bytes));
        }
    }

    private void writeToDownloads(String name, String mime, byte[] bytes) {
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/Ledger");
        try {
            Uri target = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (target == null) {
                throw new IOException("no download target");
            }
            try (OutputStream out = getContentResolver().openOutputStream(target)) {
                if (out == null) {
                    throw new IOException("no download stream");
                }
                out.write(bytes);
            }
            toast("Saved to Downloads/Ledger/" + name);
        } catch (Exception failed) {
            toast("Could not save " + name);
        }
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    private static boolean isText(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        return lower.endsWith(".html") || lower.endsWith(".js") || lower.endsWith(".css")
                || lower.endsWith(".json") || lower.endsWith(".webmanifest")
                || lower.endsWith(".svg") || lower.endsWith(".txt");
    }

    private static String mimeTypeFor(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }
}
