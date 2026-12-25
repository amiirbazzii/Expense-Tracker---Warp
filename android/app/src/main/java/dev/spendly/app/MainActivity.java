package dev.spendly.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.window.OnBackInvokedDispatcher;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.zip.ZipFile;

public final class MainActivity extends Activity {
    private final ExecutorService reader = Executors.newSingleThreadExecutor();
    private final ExecutorService updates = Executors.newSingleThreadExecutor();
    private WebUpdates releases;
    private ZipFile bundle;
    private long nextCheck;
    private int availableApk;
    private FrameLayout container;
    private WebView web;
    private WebMessagePort port;
    private SharedPreferences consent;
    private String account;
    private String requesting;
    private String failedAccount;
    private String cacheOwner;
    private BankScan.Cache cache;
    private Map<String, List<String>> copies = Collections.emptyMap();
    private boolean statusOnly;
    private Future<?> scan;
    private int generation;
    private boolean foreground;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        consent = getSharedPreferences("sms-consent", MODE_PRIVATE);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        container = new FrameLayout(this);
        container.addView(web);
        if (Build.VERSION.SDK_INT >= 35) {
            container.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(container);
        applyBars(getPreferences(MODE_PRIVATE).getInt("bars",
            (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES ? 0xff1a1a1a : Color.WHITE));
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        releases = new WebUpdates(new File(getNoBackupFilesDir(), "web"));
        updates.execute(() -> {
            ZipFile active = releases.open();
            runOnUiThread(() -> {
                if (isDestroyed()) {
                    closeBundle(active);
                    return;
                }
                bundle = active;
                web.setWebViewClient(new SpendlyClient(getAssets(), bundle, this::connect, this::disconnect));
                web.loadUrl(SpendlyClient.ORIGIN + "/add");
            });
        });
    }

    // API 26–32 only. Gestures on 33+ use OnBackInvokedDispatcher above.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() {
        back();
    }

    private void back() {
        WebMessagePort document = port;
        web.evaluateJavascript("window.dispatchEvent(new Event('spendly:back',{cancelable:true}))", result -> {
            if (foreground && document == port && "true".equals(result) && web.canGoBack()) web.goBack();
        });
    }

    @SuppressWarnings("deprecation")
    private void applyBars(int color) {
        container.setBackgroundColor(color);
        boolean light = Color.luminance(color) > 0.5;
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) {
            int flags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(light ? flags : 0, flags);
        } else {
            int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility((decor.getSystemUiVisibility() & ~flags) | (light ? flags : 0));
        }
    }

    private void checkUpdates() {
        long now = android.os.SystemClock.elapsedRealtime();
        if (now < nextCheck) return;
        nextCheck = now + 15 * 60_000L;
        updates.execute(() -> {
            try {
                int apk = releases.check();
                runOnUiThread(() -> {
                    if (isDestroyed() || apk == 0) return;
                    availableApk = apk;
                    offerUpdate();
                });
            } catch (IOException | JSONException ignored) {
                // Offline, incomplete or incompatible deploy. Retry on a later foreground.
            }
        });
    }

    private void offerUpdate() {
        if (!foreground || availableApk == 0) return;
        availableApk = 0;
        new AlertDialog.Builder(this)
            .setTitle("Android update available")
            .setMessage("Install the latest Spendly APK to get the new Android features. Your current version will keep working offline.")
            .setNegativeButton("Later", null)
            .setPositiveButton("View release", (dialog, which) -> {
                Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(
                    "https://github.com/amiirbazzii/Expense-Tracker---Warp/releases/latest"));
                try { startActivity(view); } catch (android.content.ActivityNotFoundException ignored) {}
            }).show();
    }

    private static void closeBundle(ZipFile zip) {
        if (zip != null) try { zip.close(); } catch (IOException ignored) {}
    }

    private void connect() {
        if (port != null) return;
        WebMessagePort[] channel = web.createWebMessageChannel();
        port = channel[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort source, WebMessage message) {
                if (channel[0] != port || message.getData() == null) return;
                try {
                    handle(new JSONObject(message.getData()));
                } catch (JSONException ignored) {
                    // Messages outside the bridge protocol have no effect.
                }
            }
        });
        web.postWebMessage(new WebMessage("spendly:sms", new WebMessagePort[]{channel[1]}),
            SpendlyClient.ORIGIN);
    }

    private void disconnect() {
        cancelScan();
        account = null;
        if (port != null) port.close();
        port = null;
    }

    private boolean hasPermission() {
        return checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean enabled() {
        return account != null && account.equals(consent.getString("account", null)) && hasPermission();
    }

    private void handle(JSONObject message) throws JSONException {
        String action = message.getString("action");
        if (action.equals("bars")) {
            String hex = message.getString("color");
            // CSS minification can shorten #ffffff to #fff.
            if (hex.matches("#[a-fA-F0-9]{3}")) {
                hex = hex.replaceFirst("#(.)(.)(.)", "#$1$1$2$2$3$3");
            }
            if (!hex.matches("#[a-fA-F0-9]{6}")) return;
            int color = Color.parseColor(hex);
            applyBars(color);
            getPreferences(MODE_PRIVATE).edit().putInt("bars", color).apply();
            return;
        }
        String user = message.getString("user");
        if (!user.matches("[a-zA-Z0-9_-]{1,128}")) return;
        if (action.equals("open") || action.equals("status")) {
            account = user;
            statusOnly = action.equals("status");
            refresh();
            return;
        }
        if (!user.equals(account)) return;
        switch (action) {
            case "close":
                cancelScan();
                account = null;
                break;
            case "enable":
                if (!foreground || requesting != null) break;
                // Confirm separately even if a different Spendly account granted the OS permission.
                new AlertDialog.Builder(this)
                    .setTitle("Review bank messages?")
                    .setMessage("Spendly needs SMS access to find expenses and income in bank messages from the last 30 days. " +
                        "Messages are checked on this phone. Only transactions you save sync to your account. " +
                        "You can turn this off in Settings under Bank messages.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Continue", (dialog, button) -> {
                        if (!user.equals(account)) return;
                        requesting = user;
                        if (hasPermission()) finishRequest();
                        else requestPermissions(new String[]{Manifest.permission.READ_SMS}, 1);
                    }).show();
                break;
            case "settings":
                if (foreground && !hasPermission()) {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName())));
                }
                break;
            case "disable":
                if (user.equals(consent.getString("account", null))) consent.edit().remove("account").apply();
                if (user.equals(failedAccount)) failedAccount = null;
                refresh();
                break;
            case "retry":
                if (statusOnly) refresh(true);
                break;
            case "handled":
                if (!enabled()) break;
                JSONArray ids = message.has("ids") ? message.getJSONArray("ids")
                    : new JSONArray().put(message.getString("id"));
                SharedPreferences.Editor editor = handled().edit();
                for (int i = 0; i < ids.length(); i++) {
                    String id = ids.getString(i);
                    if (!id.matches("[0-9]{1,19}-[0-9]{1,16}")) return;
                    long now = System.currentTimeMillis();
                    editor.putLong(id, now);
                    for (String copy : copies.getOrDefault(id, Collections.emptyList())) editor.putLong(copy, now);
                }
                editor.apply();
                refresh();
                break;
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code == 1) finishRequest();
    }

    private void finishRequest() {
        if (requesting != null && requesting.equals(account)) {
            consent.edit().putString("account", requesting).apply();
            refresh();
        }
        requesting = null;
    }

    private SharedPreferences handled() {
        return getSharedPreferences("sms-handled-" + account, MODE_PRIVATE);
    }

    private void cancelScan() {
        generation++;
        if (scan != null) scan.cancel(true);
    }

    private void refresh() {
        refresh(false);
    }

    private void refresh(boolean retry) {
        cancelScan();
        if (account == null || !account.equals(cacheOwner) || !enabled()) {
            cacheOwner = null;
            cache = null;
            copies = Collections.emptyMap();
        }
        if (!foreground || port == null || account == null) return;
        if (!enabled()) {
            send(account.equals(consent.getString("account", null)) ? "denied" : "off", new SmsInbox());
            return;
        }
        // Visiting Settings does not read the inbox. Only an explicit retry scans here.
        if (statusOnly && !retry) {
            send(account.equals(failedAccount) ? "error" : "ready", new SmsInbox());
            return;
        }
        int current = generation;
        SharedPreferences handled = handled();
        if (cache == null) {
            cacheOwner = account;
            cache = new BankScan.Cache();
        }
        BankScan.Cache snapshot = cache;
        scan = reader.submit(() -> {
            try {
                SmsInbox rows = SmsInbox.read(getContentResolver(), handled, snapshot);
                runOnUiThread(() -> {
                    if (current != generation || !enabled()) return;
                    failedAccount = null;
                    copies = rows.copies;
                    send("ready", statusOnly ? new SmsInbox() : rows);
                });
            } catch (RuntimeException | JSONException error) {
                runOnUiThread(() -> {
                    if (current != generation) return;
                    boolean allowed = hasPermission();
                    failedAccount = allowed ? account : null;
                    send(allowed ? "error" : "denied", new SmsInbox());
                });
            }
        });
    }

    private void send(String status, SmsInbox inbox) {
        try {
            JSONObject reply = new JSONObject().put("user", account).put("status", status).put("rows", inbox.rows)
                .put("extraIncome", inbox.extraIncome).put("extraExpenses", inbox.extraExpenses);
            port.postMessage(new WebMessage(reply.toString()));
        } catch (JSONException error) {
            throw new IllegalStateException(error);
        }
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        web.onResume();
        offerUpdate();
        checkUpdates();
        refresh();
    }

    @Override protected void onPause() {
        foreground = false;
        cancelScan();
        web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        disconnect();
        reader.shutdownNow();
        updates.shutdownNow();
        container.removeView(web);
        web.destroy();
        closeBundle(bundle);
        super.onDestroy();
    }
}
