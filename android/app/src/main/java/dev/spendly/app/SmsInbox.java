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
    private static final String FILTER = "date >= ? AND (body LIKE '%ریال%' OR body LIKE '%ريال%' " +
        "OR body LIKE '%توم%' OR body LIKE '%﷼%' OR body LIKE '%IRR%' OR body LIKE '%مانده%' " +
        "OR body LIKE '%موجود%' OR body LIKE '%قابل برداشت%' OR body LIKE '%اعتبار باقی%')";

    final JSONArray rows = new JSONArray();
    final JSONArray extraIncome = new JSONArray();
    final JSONArray extraExpenses = new JSONArray();
    final Map<String, List<String>> copies = new HashMap<>();

    static SmsInbox read(ContentResolver resolver, SharedPreferences handled, BankScan.Cache cache) throws JSONException {
        long since = System.currentTimeMillis() - WINDOW;
        SharedPreferences.Editor expired = handled.edit();
        for (String id : handled.getAll().keySet()) {
            if (handled.getLong(id, 0) < since) expired.remove(id);
        }
        expired.apply();

        SmsInbox inbox = new SmsInbox();
        BankScan scan = new BankScan(cache);
        try (Cursor cursor = resolver.query(Sms.Inbox.CONTENT_URI, COLUMNS, FILTER,
                new String[]{Long.toString(since)}, "date DESC, _id DESC")) {
            if (cursor == null) throw new IllegalStateException("SMS provider unavailable");
            while (cursor.moveToNext()) {
                if (Thread.currentThread().isInterrupted()) return inbox;
                long date = cursor.getLong(1);
                String id = cursor.getLong(0) + "-" + date;
                scan.add(id, date, cursor.getString(2), cursor.getString(3), handled.contains(id));
            }
        }
        int income = 0, expenses = 0;
        for (BankScan.Suggestion suggestion : scan.finish()) {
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
