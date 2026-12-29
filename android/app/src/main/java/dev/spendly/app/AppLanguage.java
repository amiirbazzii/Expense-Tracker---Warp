package dev.spendly.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.view.ContextThemeWrapper;

import java.util.Locale;

/** Mirrors the WebView preference for native dialogs and background SMS alerts. */
final class AppLanguage {
    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("appearance", Context.MODE_PRIVATE);
    }

    static boolean set(Context context, String code) {
        if (!"en".equals(code) && !"fa".equals(code)) return false;
        SharedPreferences prefs = preferences(context);
        if (code.equals(prefs.getString("language", "en"))) return false;
        prefs.edit().putString("language", code).apply();
        return true;
    }

    static Context localized(Context base) {
        String code = preferences(base).getString("language", "en");
        Configuration override = new Configuration();
        override.setLocale(Locale.forLanguageTag(code));
        // Keep the Activity's window token when building a dialog.
        ContextThemeWrapper wrapper = new ContextThemeWrapper(base, R.style.Spendly);
        wrapper.applyOverrideConfiguration(override);
        return wrapper;
    }

    private AppLanguage() {}
}
