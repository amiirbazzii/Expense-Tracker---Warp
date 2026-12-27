package dev.spendly.app;

import android.content.ContentResolver;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.provider.Telephony.Sms;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

final class SmsInbox {
    private static final long WINDOW = TimeUnit.DAYS.toMillis(30);
    private static final int LIMIT = 150;
    private static final String[] COLUMNS = {Sms._ID, Sms.DATE, Sms.ADDRESS, Sms.BODY};

    // Return only messages containing a currency or balance marker. Sender
    // and header recognition run locally, including for numeric shortcodes.
    private static final String[] MARKERS = {
        "ریال", "ريال", "توم", "﷼", "IRR", "مانده", "موجود", "قابل برداشت", "اعتبار باقی"
    };
    private static final String FILTER = "date >= ? AND (body LIKE '%" +
        String.join("%' OR body LIKE '%", MARKERS) + "%')";

    final JSONArray rows = new JSONArray();
    final JSONArray extraIncome = new JSONArray();
    final JSONArray extraExpenses = new JSONArray();
    final Map<String, List<String>> copies = new HashMap<>();

    String reviewId;

    // Match the provider filter before starting any query for an incoming SMS.
    static boolean mayMatch(String body) {
        String text = body.toUpperCase(java.util.Locale.ROOT);
        for (String marker : MARKERS) if (text.contains(marker)) return true;
        return false;
    }

    // The provider can normalize line breaks while storing multipart messages.
    static String findDelivery(ContentResolver resolver, String sender, String body, long received) {
        String text = body.replace("\r", "");
        try (Cursor cursor = resolver.query(Sms.Inbox.CONTENT_URI, COLUMNS, FILTER,
                new String[]{Long.toString(received - 60_000L)}, "date DESC, _id DESC")) {
            if (cursor == null) return null;
            while (cursor.moveToNext()) {
                String stored = cursor.getString(3);
                if (stored != null && sender.equals(cursor.getString(2)) && text.equals(stored.replace("\r", ""))) {
                    return cursor.getLong(0) + "-" + cursor.getLong(1);
                }
            }
            return null;
        }
    }

    static BankScan.Suggestion pendingDelivery(ContentResolver resolver, SharedPreferences handled, String id) {
        return BankScan.find(scan(resolver, handled, new BankScan.Cache()), id);
    }

    private static List<BankScan.Suggestion> scan(ContentResolver resolver, SharedPreferences handled, BankScan.Cache cache) {
        long since = System.currentTimeMillis() - WINDOW;
        SharedPreferences.Editor expired = handled.edit();
        for (String id : handled.getAll().keySet()) {
            if (handled.getLong(id, 0) < since) expired.remove(id);
        }
        expired.apply();

        BankScan scan = new BankScan(cache);
        try (Cursor cursor = resolver.query(Sms.Inbox.CONTENT_URI, COLUMNS, FILTER,
                new String[]{Long.toString(since)}, "date DESC, _id DESC")) {
            if (cursor == null) throw new IllegalStateException("SMS provider unavailable");
            while (cursor.moveToNext()) {
                if (Thread.currentThread().isInterrupted()) return java.util.Collections.emptyList();
                long date = cursor.getLong(1);
                String id = cursor.getLong(0) + "-" + date;
                scan.add(id, date, cursor.getString(2), cursor.getString(3), handled.contains(id));
            }
        }
        return scan.finish();
    }

    static SmsInbox read(ContentResolver resolver, SharedPreferences handled, BankScan.Cache cache, String target) throws JSONException {
        SmsInbox inbox = new SmsInbox();
        List<BankScan.Suggestion> items = scan(resolver, handled, cache);
        // A receipt may have been merged with another message since posting.
        // Reserve one visible slot even if 150 newer messages have arrived.
        BankScan.Suggestion selected = BankScan.find(items, target);
        if (selected != null) {
            inbox.reviewId = selected.id;
            items.remove(selected);
            items.add(0, selected);
        }
        int income = 0, expenses = 0;
        for (BankScan.Suggestion suggestion : items) {
            BankSms row = suggestion.row;
            String id = suggestion.id;
            if (!suggestion.copies.isEmpty()) inbox.copies.put(id, suggestion.copies);
            // Dismiss all also includes receipts beyond the visible limit.
            String kind = row.reviewKind();
            boolean isIncome = kind.equals("income");
            if ((isIncome ? ++income : ++expenses) > LIMIT) {
                (isIncome ? inbox.extraIncome : inbox.extraExpenses).put(id);
                continue;
            }
            List<String> keys = isIncome ? null : suggestion.receiptKeys();
            inbox.rows.put(new JSONObject()
                .put("receiptKeys", keys == null || keys.isEmpty() ? null : new JSONArray(keys))
                .put("id", id).put("date", suggestion.date).put("bank", row.bank)
                .put("kind", kind).put("amount", row.amount).put("assumedRial", row.assumedRial)
                .put("roundUp", row.roundUp > 0 ? row.roundUp : null)
                .put("receiptCount", suggestion.copies.size() + 1)
                .put("last4", row.last4).put("title", row.title).put("detail", row.detail));
        }
        return inbox;
    }
}
