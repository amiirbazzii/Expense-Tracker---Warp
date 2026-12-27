package dev.spendly.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.net.Uri;

import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** Only Spendly's review alerts. No access to other apps' notifications. */
final class BankAlerts {
    static final String CHANNEL = "bank-review";
    static final String REVIEW = "dev.spendly.app.REVIEW";
    private static final String OWNER = "owner";
    private static final int NOTICE = 1;
    private static final long EXPIRY = TimeUnit.DAYS.toMillis(1);
    private final Context context;
    private final SharedPreferences preferences;
    private final NotificationManager manager;

    BankAlerts(Context context) {
        this.context = context.getApplicationContext();
        preferences = context.getSharedPreferences("bank-alerts", Context.MODE_PRIVATE);
        manager = context.getSystemService(NotificationManager.class);
    }

    boolean allowed() {
        if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED ||
            context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED ||
            (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) || !manager.areNotificationsEnabled()) return false;
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    String owner() {
        String user = preferences.getString(OWNER, null);
        return user != null && user.equals(context.getSharedPreferences("sms-consent", Context.MODE_PRIVATE)
            .getString("account", null)) ? user : null;
    }

    String status(String user) {
        return !user.equals(owner()) ? "off" : allowed() ? "on" : "blocked";
    }

    void enable(String user) {
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Bank transactions",
            NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Review a new expense, income or refund from a bank message.");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        manager.createNotificationChannel(channel);
        if (!user.equals(owner())) disable();
        preferences.edit().putString(OWNER, user).apply();
    }

    void disable() {
        for (String id : preferences.getAll().keySet()) {
            String tag = preferences.getString(id, null);
            if (!OWNER.equals(id) && tag != null && !tag.isEmpty()) manager.cancel(tag, NOTICE);
        }
        preferences.edit().clear().apply();
    }

    void cancel(String id) {
        if (OWNER.equals(id)) return;
        String tag = preferences.getString(id, null);
        if (tag == null || tag.isEmpty()) return;
        manager.cancel(tag, NOTICE);
        // Keep the ID for deduplication, but invalidate the tap token immediately.
        preferences.edit().putString(id, "").apply();
    }

    // The immutable PendingIntent carries an opaque URI with a single-use token.
    // A launcher intent or externally supplied row ID cannot select a message.
    String target(Intent intent) {
        if (intent == null || !REVIEW.equals(intent.getAction()) || owner() == null || !allowed()) return null;
        Uri data = intent.getData();
        if (data == null || !"spendly-review".equals(data.getScheme())) return null;
        String token = data.getSchemeSpecificPart();
        if (token == null || token.length() != 36) return null;
        for (String id : preferences.getAll().keySet()) {
            if (fresh(id) && token.equals(preferences.getString(id, null))) {
                cancel(id);
                return id;
            }
        }
        return null;
    }

    private static boolean fresh(String id) {
        return id.matches("[0-9]{1,19}-[0-9]{1,16}") &&
            Long.parseLong(id.substring(id.indexOf('-') + 1)) > System.currentTimeMillis() - EXPIRY;
    }

    // Called on the main thread after scanning. Re-check consent and handled IDs
    // in case Settings changed or the user saved while work was in flight.
    void post(String user, BankScan.Suggestion suggestion) {
        if (!user.equals(owner()) || !allowed() || !fresh(suggestion.id)) return;
        SharedPreferences handled = context.getSharedPreferences("sms-handled-" + user, Context.MODE_PRIVATE);
        if (handled.contains(suggestion.id) || preferences.contains(suggestion.id)) return;
        for (String copy : suggestion.copies) {
            if (handled.contains(copy) || preferences.contains(copy)) return;
        }

        String token = UUID.randomUUID().toString();
        Intent open = new Intent(context, MainActivity.class).setAction(REVIEW)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .setData(Uri.fromParts("spendly-review", token, null));
        PendingIntent tap = PendingIntent.getActivity(context, 0, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_ONE_SHOT);
        BankSms row = suggestion.row;
        String title = title(row);
        Notification redacted = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_transaction).setContentTitle("Spendly")
            .setContentText("A transaction is ready to review.").build();
        Notification notice = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_transaction)
            .setColor("income".equals(row.kind) ? 0xff00795d : 0xff3669c9)
            .setContentTitle(title)
            .setContentText("Check the details before saving to Spendly.")
            .addAction(new Notification.Action.Builder(null, "Review and save", tap).build())
            .setWhen(suggestion.date).setShowWhen(true)
            .setContentIntent(tap).setAutoCancel(true).setTimeoutAfter(EXPIRY)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(redacted)
            .build();
        manager.notify(token, NOTICE, notice);
        SharedPreferences.Editor edit = preferences.edit();
        for (String id : preferences.getAll().keySet()) if (!OWNER.equals(id) && !fresh(id)) edit.remove(id);
        edit.putString(suggestion.id, token).apply();
    }

    static String title(BankSms row) {
        if ("refund".equals(row.detail)) return "Refund detected";
        if ("pol".equals(row.detail)) return "Possible transfer";
        return "income".equals(row.kind) ? "Income detected" : "Expense detected";
    }
}
