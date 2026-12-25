package dev.spendly.app;

import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

public class BankScanTest {
    private static final String ACCOUNT = "111.222.33333333.4";
    private static final String CREDIT = ACCOUNT + " +35,000 09/14_12:30 مانده: 99,000";
    private static final String HEADER = "*بانکداري ديجيتالي پاسارگاد*\nقسط به مبلغ ۲۵٬۰۰۰ ریال وصول شد";
    private static final String STORE = "دیجی‌کالا،۱۲۳٬۴۵۰ تومان بابت سفارش ۹۹۹ به کارت شما بازگردانده شد.\nکد پیگیری بازپرداخت: 654321";
    private static final String BANK = "واریز 1,234,500 ریال\nشماره پیگیری: 654321\nمانده: ۵۰۰ ریال";

    private final BankScan.Cache cache = new BankScan.Cache();

    @Test public void keepsOnlyMatchingFingerprintsWhenBankAndMerchantMessagesArePaired() {
        BankScan scan = new BankScan(cache);
        scan.add("3", 300, "Tejarat", BANK, false);
        scan.add("2", 200, "000", STORE, false);
        scan.add("1", 100, "Tejarat", "برداشت 1,234,500 ریال\\nبابت سفارش 999\\nمانده: ۵۰۰ ریال", false);
        List<BankScan.Suggestion> rows = scan.finish();
        assertEquals(2, rows.size());
        List<String> keys = rows.get(0).receiptKeys();
        assertEquals(2, keys.size());
        assertTrue(keys.containsAll(rows.get(1).receiptKeys()));
        assertEquals(1, rows.get(1).receiptKeys().size());
        assertTrue(keys.get(0).matches("r:[A-Za-z0-9+/]{43}="));
        assertTrue(keys.get(1).matches("o:[A-Za-z0-9+/]{43}="));
    }

    private BankScan start(boolean hidden) {
        BankScan scan = new BankScan(cache);
        scan.add("1-3", 3, "30000", CREDIT, hidden);
        scan.add("2-2", 2, "30000", HEADER, true);
        scan.add("3-1", 1, "B.Pasargad", CREDIT.replace("35,000", "65,000"), true);
        return scan;
    }

    @Test public void learnsFromHandledStatementsWithoutResurfacingThemOrPersistingStaleEvidence() {
        List<BankScan.Suggestion> result = start(false).finish();
        assertEquals(1, result.size());
        BankSms row = result.get(0).row;
        assertEquals("pasargad", row.bank);
        assertEquals("income", row.kind);
        assertFalse(row.assumedRial);
        assertEquals(3500, row.amount, 0);
        assertEquals("", row.last4);
        assertTrue(start(true).finish().isEmpty());

        BankScan missing = new BankScan(cache);
        missing.add("1-3", 3, "30000", CREDIT, false);
        missing.add("2-2", 2, "30000", HEADER, true);
        assertTrue(missing.finish().isEmpty());

        BankScan other = new BankScan(cache);
        other.add("3-1", 1, "B.Pasargad", CREDIT, true);
        other.add("2-2", 2, "30000", HEADER, true);
        other.add("1-3", 3, "30000", CREDIT.replace("+35,000", "-53,000"), false);
        assertEquals("expense", other.finish().get(0).row.kind);
    }

    @Test public void rejectsConflictingOrInsufficientEvidenceAndUntrustedFormats() {
        BankScan conflict = start(false);
        conflict.add("4-4", 4, "30000", "بانک ملت\nواریز ۲۵,۰۰۰ ریال", true);
        assertTrue(conflict.finish().isEmpty());
        conflict = start(false);
        conflict.add("4-4", 4, "RQBank", CREDIT, true);
        assertTrue(conflict.finish().isEmpty());
        BankScan unrelated = start(true);
        unrelated.add("4-4", 4, "30001", CREDIT, false);
        unrelated.add("5-5", 5, "30000", CREDIT.replace("111.", "888."), false);
        unrelated.add("6-6", 6, "30000", CREDIT + "\nرمز ورود", false);
        unrelated.add("7-7", 7, "30000", CREDIT.replace("+", ""), false);
        unrelated.add("8-8", 8, "30000", "واریز ۲۵,۰۰۰ ریال", false);
        assertTrue(unrelated.finish().isEmpty());
    }

    @Test public void recognizesOnlyConfirmedReturns() {
        BankSms row = BankSms.parse("000", STORE);
        assertNotNull(row);
        assertEquals("refund", row.detail);
        assertEquals("income", row.kind);
        assertEquals("expense", row.reviewKind());
        assertEquals("income", BankSms.parse("Mellat", BANK).reviewKind());
        assertEquals("Digikala", row.title);
        assertEquals("other", row.bank);
        assertEquals(123450, row.amount, 0);
        assertEquals("Store refund", BankSms.parse("000", STORE.replace("دیجی‌کالا", "فروشگاه")).title);
        BankSms bank = BankSms.parse("Mellat", "مبلغ 900,000 ریال بابت برگشت وجه به کارت ****۱۲۳۴ واریز شد.");
        assertEquals("refund", bank.detail);
        assertEquals("1234", bank.last4);
        assertEquals(90000, bank.amount, 0);
        for (String bad : new String[] {
            STORE.replace("شد.", "خواهد شد."), STORE.replace("شد.", "نشد."),
            STORE.replace("شد.", "نگردید."), STORE.replace("شد.", "نشده است."),
            STORE.replace("۱۲۳٬۴۵۰", "۰"), STORE.replace("۱۲۳٬۴۵۰", "-۵۰۰"),
            STORE.replace("۱۲۳٬۴۵۰", "۱۲۳٬۴۵"), STORE.replace("به کارت", "از کارت"),
            STORE + "\nرمز پویا", STORE + " https://example.org", STORE + " و ۲۸۰ ریال",
            "دیجی‌کالا\nبازگشت وجه سفارش انجام شد. ۹۰٬۰۰۰ تومان به کارت شما واریز خواهد شد.",
            "بازگشت وجه سفارش شما به مبلغ ۳۰۰,۰۰۰ ریال در حال بررسی است"
        }) assertNull(bad, BankSms.parse("000", bad));
    }

    @Test public void groupsReferencesEvenWhenOtherCreditsHaveTheSameAmount() {
        BankScan scan = new BankScan(cache);
        scan.add("1-5", 5, "000", STORE, false);
        scan.add("2-4", 4, "000", STORE, false);
        scan.add("3-3", 3, "BankMellat", BANK, false);
        scan.add("4-2", 2, "BankMellat", BANK.replace("654321", "654322"), false);
        scan.add("5-1", 1, "BankMellat", BANK.replace("واریز", "برداشت"), false);
        List<BankScan.Suggestion> result = scan.finish();
        assertEquals(3, result.size());
        BankScan.Suggestion refund = result.get(0);
        assertEquals("3-3", refund.id);
        assertEquals("mellat", refund.row.bank);
        assertEquals("Digikala", refund.row.title);
        assertEquals("refund", refund.row.detail);
        assertEquals("expense", refund.row.reviewKind());
        assertEquals(2, refund.copies.size());
        assertNull(result.get(1).row.detail);
        assertEquals("expense", result.get(2).row.kind);
    }

    @Test public void handledCopiesDoNotReappearAndTheCacheDoesNotRetainOldGroups() {
        for (boolean storeFirst : new boolean[]{false, true}) {
            BankScan scan = new BankScan(cache);
            scan.add("1-2", 2, "000", STORE, storeFirst);
            scan.add("2-1", 1, "BankMellat", BANK, !storeFirst);
            assertTrue(scan.finish().isEmpty());
        }
        BankScan bankOnly = new BankScan(cache);
        bankOnly.add("2-1", 1, "BankMellat", BANK, false);
        assertNull(bankOnly.finish().get(0).row.detail);
    }

    @Test public void requiresMoreThanAnEqualAmountAndSkipsAmbiguousPairs() {
        String explicit = "برگشت وجه ۱,۲۳۴,۵۰۰ ریال به حساب شما واریز شد";
        for (int i = 0; i < 3; i++) {
            BankScan scan = new BankScan(cache);
            scan.add("1-2", 2, "000", STORE, false);
            scan.add("2-1", 1, "Mellat", i == 0 ? "واریز ۱۲۳۴۵۰ تومان" : explicit, false);
            if (i == 2) scan.add("3-1", 1, "Tejarat", explicit, false);
            assertEquals(new int[]{2, 1, 3}[i], scan.finish().size());
        }
        BankScan separated = new BankScan(cache);
        separated.add("1-2", 90_000_000, "000", STORE, false);
        separated.add("2-1", 1, "Mellat", BANK, false);
        assertEquals(2, separated.finish().size());
    }

    @Test public void collapsesOnlyConfidentRepeats() {
        BankScan scan = new BankScan(cache);
        scan.add("1-5", 5, "B.Pasargad", CREDIT, false);
        scan.add("2-4", 4, "B.Pasargad", CREDIT, false);
        scan.add("3-3", 3, "B.Pasargad", CREDIT.replace("99,000", "134,000"), false);
        scan.add("4-2", 2, "Mellat", "خرید ۶۰۰۰۰ ریال", false);
        scan.add("5-1", 1, "Mellat", "خرید ۶۰۰۰۰ ریال", false);
        List<BankScan.Suggestion> result = scan.finish();
        assertEquals(4, result.size());
        assertEquals("2-4", result.get(0).copies.get(0));
    }
}
