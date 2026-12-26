package io.github.galandras12.citysimulator;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Teljes képernyős WebView, amely a csomagba épített játékot nyitja meg, hálózat nélkül. */
public class MainActivity extends Activity {
    // A Google által erre a célra fenntartott cím: sosem a hálózatról, hanem az assets mappából töltődik.
    // Állandó https-eredet kell, hogy a localStorage, az IndexedDB és a vágólap is működjön.
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int PICK = 1, SAVE = 2, MIN_WEBVIEW = 105;
    private static final Map<String, String> TYPES = Map.of("html", "text/html", "css", "text/css", "js", "text/javascript");

    private FrameLayout root;
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private String pendingSave;
    private int crashes;
    private long lastCrash;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            // a képernyő-billentyűzet ne takarja el a beviteli mezőt
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                v.setPadding(0, 0, 0, insets.getInsets(WindowInsets.Type.ime()).bottom);
                return insets;
            });
        }
        if (tooOld()) {
            fail(R.string.old);
            return;
        }
        createWeb();
    }

    private void fail(int message) {
        if (isFinishing()) return;
        new AlertDialog.Builder(this).setMessage(message).setCancelable(false)
                .setPositiveButton(android.R.string.ok, (d, w) -> finish()).show();
    }

    private static boolean tooOld() {
        PackageInfo info = WebView.getCurrentWebViewPackage();
        if (info == null || info.versionName == null) return false;
        try { return Integer.parseInt(info.versionName.split("\\.")[0]) < MIN_WEBVIEW; }
        catch (NumberFormatException e) { return false; }
    }

    private void createWeb() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.requestFocus();
        web.loadUrl(START);
    }

    /** A játék saját fájljait szolgálja ki; minden mást a rendszer böngészőjére bíz. */
    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            if (HOST.equals(url.getHost()) && path != null) {
                String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
                try {
                    if (type != null) return new WebResourceResponse(type, "utf-8", getAssets().open("game" + path));
                } catch (IOException e) { /* nincs ilyen fájl: 404 */ }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (HOST.equals(request.getUrl().getHost())) return false;
            if ("https".equals(request.getUrl().getScheme())) open(new Intent(Intent.ACTION_VIEW, request.getUrl()), -1);
            return true;
        }

        // Memóriahiány miatt leállított megjelenítő: új WebView, a játék az automatikus mentésből folytatódik.
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            root.removeView(view);
            view.destroy();
            if (view != web) return true;
            web = null;
            // egy percen belüli harmadik leállásnál nem próbálkozik tovább, nehogy végtelen ciklusba kerüljön
            long now = SystemClock.elapsedRealtime();
            crashes = now - lastCrash < 60_000 ? crashes + 1 : 1;
            lastCrash = now;
            if (crashes < 3) createWeb(); else fail(R.string.crashed);
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picker != null) picker.onReceiveValue(null);
            picker = callback;
            // a .citysim.json fájlokat sok fájlkezelő nem ismeri fel JSON-ként, ezért minden fájl választható
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            if (!open(intent, PICK)) { picker.onReceiveValue(null); picker = null; }
            return true;
        }
    }

    /** A játék ezen át kér fájlba mentést (a WebView nem tud blob-letöltést). */
    private class Bridge {
        @JavascriptInterface
        public void save(String name, String text) {
            runOnUiThread(() -> {
                pendingSave = text;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                if (!open(intent, SAVE)) saved(false);
            });
        }
    }

    private boolean open(Intent intent, int code) {
        try {
            if (code < 0) startActivity(intent); else startActivityForResult(intent, code);
            return true;
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.nothing, Toast.LENGTH_LONG).show();
            return false;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK && picker != null) {
            picker.onReceiveValue(uri == null ? null : new Uri[]{uri});
            picker = null;
        }
        if (code == SAVE) {
            String text = pendingSave;
            pendingSave = null;
            if (uri == null) return;                       // a felhasználó mégsem mentett
            boolean ok = false;
            if (text != null) try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                ok = true;
            } catch (IOException | RuntimeException e) { /* a játék jelzi a hibát */ }
            saved(ok);
        }
    }

    private void saved(boolean ok) {
        if (web != null) web.evaluateJavascript("dispatchEvent(new CustomEvent('appsaved', { detail: " + ok + " }))", null);
    }

    /* --- vissza gomb: előbb a nyitott ablakot zárja, aztán háttérbe teszi a játékot --- */
    // Igaz, ha bezárt valamit. Ami nem zárható be (az első indítás ablaka), annál hamis, így a játékos kiléphet.
    private static final String CLOSE = "(() => {"
            + "const d = [...document.querySelectorAll('dialog[open]')].pop();"
            + "if (d) { if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); return !d.open; }"
            + "if (!document.querySelector('#menu:not([hidden]), #inspector:not([hidden]), #confirm:not([hidden])')) return false;"
            + "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));"
            + "return true; })()";

    @Override
    public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript(CLOSE, closed -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsets.Type.systemBars());
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }

    @Override
    protected void onDestroy() {
        if (web != null) { root.removeView(web); web.destroy(); web = null; }
        super.onDestroy();
    }
}
