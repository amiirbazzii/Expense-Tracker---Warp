package dev.spendly.app;

import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

public class BankAlertsTest {
    private static final String DEBIT = "برداشت ۱۰۰٬۰۰۰ ریال\nمانده ۹۹۹ ریال";
    private static final String CREDIT = "واریز ۲۵۰٬۰۰۰ ریال\nمانده ۹۹۹ ریال";

    @Test public void onlyTheDeliveredIdCanTriggerReview() {
        BankScan scan = new BankScan(new BankScan.Cache());
        scan.add("4-4", 4, "Tejarat", DEBIT, false);
        scan.add("3-3", 3, "Tejarat", CREDIT, false);
        scan.add("2-2", 2, "Tejarat", DEBIT + "\nرمز یکبار مصرف", false);
        scan.add("1-1", 1, "Tejarat", DEBIT, true);
        List<BankScan.Suggestion> pending = scan.finish();
        assertEquals(2, pending.size());
        assertEquals("Expense detected", BankAlerts.title(BankScan.find(pending, "4-4").row));
        assertEquals("Income detected", BankAlerts.title(BankScan.find(pending, "3-3").row));
        assertNull(BankScan.find(pending, "2-2"));
        assertNull(BankScan.find(pending, "1-1"));
        assertNull(BankScan.find(pending, "5-5"));
        assertNull(BankScan.find(pending, null));
    }

    @Test public void repeatedReceiptResolvesToOnePendingItemAndOnePrivateTitle() {
        BankScan scan = new BankScan(new BankScan.Cache());
        String text = CREDIT + "\nشماره پیگیری ۱۲۳۴۵۶";
        scan.add("2-2", 2, "Tejarat", text, false);
        scan.add("1-1", 1, "Tejarat", text, false);
        List<BankScan.Suggestion> pending = scan.finish();
        assertEquals(1, pending.size());
        assertSame(BankScan.find(pending, "2-2"), BankScan.find(pending, "1-1"));
        assertEquals("Refund detected", BankAlerts.title(pending.get(0).row.withRefund("Private merchant")));
    }

    @Test public void ignoreOrdinaryMessagesBeforeReadingInbox() {
        assertFalse(SmsInbox.mayMatch("hello"));
        assertTrue(SmsInbox.mayMatch(DEBIT));
        assertTrue(SmsInbox.mayMatch("پرداخت ۱۲۳ تومان"));
        assertTrue(SmsInbox.mayMatch("موجودی حساب"));
    }
}
