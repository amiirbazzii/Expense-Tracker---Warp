package dev.spendly.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Telephony.Sms;
import android.telephony.SmsMessage;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Observe only protected SMS deliveries. Never abort a broadcast or modify the inbox. */
public final class BankMessageReceiver extends BroadcastReceiver {
    private static final ThreadPoolExecutor WORKER = new ThreadPoolExecutor(0, 1, 30, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(8));

    @Override public void onReceive(Context context, Intent intent) {
        if (!Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        long received = System.currentTimeMillis();
        long deadline = SystemClock.elapsedRealtime() + 6500;
        PendingResult pending = goAsync();
        Context app = context.getApplicationContext();
        try {
            WORKER.execute(() -> {
                boolean posting = false;
                try {
                    if (SystemClock.elapsedRealtime() >= deadline) return;
                    BankAlerts alerts = new BankAlerts(app);
                    String user = alerts.owner();
                    if (user == null || !alerts.allowed()) return;
                    SmsMessage[] parts = Sms.Intents.getMessagesFromIntent(intent);
                    if (parts == null || parts.length == 0 || parts.length > 32) return;
                    String from = parts[0].getOriginatingAddress();
                    if (from == null) return;
                    StringBuilder body = new StringBuilder();
                    for (SmsMessage part : parts) {
                        if (part == null || !from.equals(part.getOriginatingAddress()) ||
                            part.getMessageBody() == null) return;
                        body.append(part.getMessageBody());
                        if (body.length() > 2000) return;
                    }

                    // The default SMS app can still be inserting the row. Only alert for
                    // the exact new delivery, never for older pending suggestions.
                    if (!SmsInbox.mayMatch(body.toString())) return;
                    String id = null;
                    for (int delay : new int[]{0, 200, 600, 1200}) {
                        if (SystemClock.elapsedRealtime() + delay >= deadline) return;
                        if (delay > 0) SystemClock.sleep(delay);
                        if (!user.equals(alerts.owner())) return;
                        id = SmsInbox.findDelivery(app.getContentResolver(), from, body.toString(), received);
                        if (id != null) break;
                    }
                    if (id == null || SystemClock.elapsedRealtime() >= deadline) return;
                    SharedPreferences handled = app.getSharedPreferences("sms-handled-" + user, Context.MODE_PRIVATE);
                    BankScan.Suggestion match = SmsInbox.pendingDelivery(app.getContentResolver(), handled, id);
                    if (match != null && SystemClock.elapsedRealtime() < deadline) {
                        posting = new Handler(Looper.getMainLooper()).post(() -> {
                            try {
                                if (SystemClock.elapsedRealtime() < deadline) alerts.post(user, match);
                            } catch (RuntimeException ignored) {
                                // A disabled channel or unavailable service must not affect delivery.
                            } finally {
                                pending.finish();
                            }
                        });
                    }
                } catch (RuntimeException ignored) {
                    // Unavailable provider or malformed PDU. Leave normal SMS delivery alone.
                } finally {
                    if (!posting) pending.finish();
                }
            });
        } catch (RejectedExecutionException busy) {
            pending.finish();
        }
    }
}
