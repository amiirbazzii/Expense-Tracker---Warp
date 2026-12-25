package dev.spendly.app;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Load one local Next export, including cold starts and document navigations offline. */
final class SpendlyClient extends WebViewClient {
    static final Uri ORIGIN = Uri.parse("https://spendly.amir-hossein-b-a1011.workers.dev");
    private final AssetManager assets;
    private final ZipFile update;
    private final Runnable connect;
    private final Runnable disconnect;

    SpendlyClient(AssetManager assets, ZipFile update, Runnable connect, Runnable disconnect) {
        this.assets = assets;
        this.update = update;
        this.connect = connect;
        this.disconnect = disconnect;
    }

    private static boolean ours(Uri uri) {
        return ORIGIN.getScheme().equals(uri.getScheme()) && ORIGIN.getAuthority().equals(uri.getAuthority());
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return !ours(request.getUrl());
    }

    @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
        disconnect.run();
    }

    @Override public void onPageFinished(WebView view, String url) {
        if (ours(Uri.parse(url)) && url.equals(view.getUrl())) connect.run();
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = uri.getPath();
        if (!ours(uri)) {
            // Convex traffic goes to the network. Never navigate the host to external content.
            return request.isForMainFrame() ? missing() : null;
        }
        if ("/api/connectivity-probe".equals(path) && "HEAD".equals(request.getMethod())) return null;
        if (path == null || !path.startsWith("/") || path.contains("..") || path.contains("\\")) return missing();
        String file = path.equals("/") ? "index.html" : path.substring(1);
        if (file.lastIndexOf('.') <= file.lastIndexOf('/')) file += ".html";
        String ext = file.substring(file.lastIndexOf('.') + 1);
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        if ("js".equals(ext)) mime = "application/javascript";
        if ("txt".equals(ext)) mime = "text/x-component";
        try {
            ZipEntry entry = update == null ? null : update.getEntry(file);
            if (update != null && entry == null) return missing();
            WebResourceResponse response = new WebResourceResponse(
                mime == null ? "application/octet-stream" : mime, "UTF-8",
                update == null ? assets.open(file) : update.getInputStream(entry));
            if ("html".equals(ext)) {
                response.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
                    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
                    "img-src 'self' data: blob:; connect-src 'self' https://*.convex.cloud wss://*.convex.cloud https://*.convex.site; " +
                    "frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"));
            }
            return response;
        } catch (IOException | IllegalStateException e) {
            return missing();
        }
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(),
            new ByteArrayInputStream(new byte[0]));
    }
}
