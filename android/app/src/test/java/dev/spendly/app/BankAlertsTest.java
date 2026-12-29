package dev.spendly.app;

import java.util.List;
import java.util.Locale;
import org.junit.Test;
import static org.junit.Assert.*;

public class BankAlertsTest {
    private static final String DEBIT = "برداشت ۱۰۰٬۰۰۰ ریال\nمانده ۹۹۹ ریال";
    private static final String CREDIT = "واریز ۲۵۰٬۰۰۰ ریال\nمانده ۹۹۹ ریال";

    private String englishDetails(BankSms row) {
        return BankAlerts.details(row, Locale.US);
    }

    @Test public void localizesAmountsAndBankNamesWithoutChangingTheCardSuffix() {
        Locale fa = Locale.forLanguageTag("fa-IR");
        BankSms debit = BankSms.parse("Blu", "برداشت ۱۲۰۰۰ تومان از کارت 0123\nمانده ۵۰۰ ریال");
        assertEquals("۱۲٬۰۰۰ تومان · بلو • 0123", BankAlerts.details(debit, fa));
        assertEquals("12,000 T · Blu • 0123", englishDetails(debit));
        BankSms refund = BankSms.parse("000", "دیجی‌کالا،۱۲۳٬۴۵۰ تومان بابت سفارش ۹۹۹ به کارت شما بازگردانده شد.");
        assertEquals("۱۲۳٬۴۵۰ تومان", BankAlerts.details(refund, fa));
    }

    @Test public void showsTomanAndOnlyTheRelevantCardSuffix() {
        BankSms debit = BankSms.parse("BluBank",
            "خرید ۱٬۲۵۰٬۰۰۰ ریال از کارت ۶۰۳۷۹۹۰۰۰۰۰۰۰۱۲۳ به کارت 9876\n" +
            "پذیرنده: فروشگاه نمونه\nمانده: ۹۹۹ ریال\nشماره پیگیری: 654321");
        assertEquals("125,000 T · Blu • 0123", englishDetails(debit));
        BankSms credit = BankSms.parse("BankMellat",
            "واریز ۲۵,۰۰۱ ریال از کارت 1234 به کارت ****۴۳۲۱\nموجودی ۵۰,۰۰۰ ریال");
        assertEquals("2,500.1 T · Mellat • 4321", englishDetails(credit));
        assertEquals("9,000 T · HiBank", englishDetails(BankSms.parse("HiBank",
            "برداشت ۹۰۰۰ تومان\nبه کارت 1234\nمانده ۳,۰۰۰,۰۰۰ ریال")));
    }

    @Test public void showsTheTotalBluDebitAndNeverUsesAccountDigitsAsACard() {
        BankSms rounded = BankSms.parse("Blu", "۲۱۳,۴۵۷ ریال از حساب شما پرید.\n" +
            "و ۳۶,۵۴۳ ریال هم رند شد.\nموجودی: ۹۸۷,۶۵۴ ریال");
        assertEquals("25,000 T · Blu", englishDetails(rounded));
        String statement = "111.222.33333333.4 +1,200,000,000 09/17_18:42 مانده: 1,245,678,900";
        assertEquals("120,000,000 T · Pasargad", englishDetails(BankSms.parse("B.Pasargad", statement)));
        assertEquals("≈120,000,000 T · Mellat · Check currency",
            englishDetails(BankSms.parse("Mellat", statement)));
    }

    @Test public void marksTheDirectionOfEachPolReceipt() {
        BankSms outgoing = BankSms.parse("Tejarat", "برداشت: 80,020,000 ریال\nاز طریق: سامانه پل");
        BankSms incoming = BankSms.parse("Blu", "دریافت پل\n80,000,000 ریال به حساب شما نشست.");
        assertEquals(R.string.possible_transfer, BankAlerts.title(outgoing));
        assertEquals("−8,002,000 T · Tejarat", englishDetails(outgoing));
        assertEquals("+8,000,000 T · Blu", englishDetails(incoming));
    }

    @Test public void refundsNeverExposeOrderDetailsOrInventABank() {
        BankSms refund = BankSms.parse("Mellat", "مبلغ 900,000 ریال بابت برگشت وجه به کارت ****۱۲۳۴ واریز شد.");
        assertEquals(R.string.refund_detected, BankAlerts.title(refund));
        assertEquals("90,000 T · Mellat • 1234", englishDetails(refund));
        String store = "دیجی‌کالا،۱۲۳٬۴۵۰ تومان بابت سفارش ۹۹۹ به کارت شما بازگردانده شد.";
        assertEquals("123,450 T", englishDetails(BankSms.parse("000", store)));
        assertEquals("123,450 T · Card • 7654",
            englishDetails(BankSms.parse("000", store.replace("شما", "****۷۶۵۴"))));
    }

    @Test public void onlyTheDeliveredIdCanTriggerReview() {
        BankScan scan = new BankScan(new BankScan.Cache());
        scan.add("4-4", 4, "Tejarat", DEBIT, false);
        scan.add("3-3", 3, "Tejarat", CREDIT, false);
        scan.add("2-2", 2, "Tejarat", DEBIT + "\nرمز یکبار مصرف", false);
        scan.add("1-1", 1, "Tejarat", DEBIT, true);
        List<BankScan.Suggestion> pending = scan.finish();
        assertEquals(2, pending.size());
        assertEquals(R.string.expense_detected, BankAlerts.title(BankScan.find(pending, "4-4").row));
        assertEquals(R.string.income_detected, BankAlerts.title(BankScan.find(pending, "3-3").row));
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
        assertEquals(R.string.refund_detected, BankAlerts.title(pending.get(0).row.withRefund("Private merchant")));
    }

    @Test public void ignoreOrdinaryMessagesBeforeReadingInbox() {
        assertFalse(SmsInbox.mayMatch("hello"));
        assertTrue(SmsInbox.mayMatch(DEBIT));
        assertTrue(SmsInbox.mayMatch("پرداخت ۱۲۳ تومان"));
        assertTrue(SmsInbox.mayMatch("موجودی حساب"));
    }
}
