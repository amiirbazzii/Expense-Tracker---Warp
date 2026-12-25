package dev.spendly.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class BankSmsTest {
    @Test public void includesBluRoundUpsInOneDebitWithoutTheBalance() {
        String debit = "بلو\nبرداشت رُند\nمشتری عزیز، 213,457 ریال از حساب شما پرید.\n" +
            "و 36,543 ریال هم رند شد.\nموجودی: 9,876,543 ریال\n۱۷:۳۵\n۱۴۰۵.۰۸.۱۱";
        BankSms row = BankSms.parse("000", debit);
        assertNotNull(row);
        assertEquals("expense", row.kind);
        assertEquals(25000, row.amount, 0);
        assertEquals(3654.3, row.roundUp, 0);
        assertEquals("", row.last4);
        assertEquals("", row.title);
        BankSms toman = BankSms.parse("BluBank",
            "۳۴٬۰۰۰ تومان از کارت شما کسر شد؛ و ۱٬۰۰۰ تومان رُند شد.");
        assertEquals(35000, toman.amount, 0);
        assertEquals(1000, toman.roundUp, 0);
        assertEquals(25000, BankSms.parse("blu", debit.replace("213,457", "223,000")
            .replace("36,543", "27,000").replace("پرید.\nو", "پرید، همچنین")).amount, 0);
        assertNull(BankSms.parse("blu", "برداشت رند\nو ۱۲۳۴ ریال هم رند شد.\nموجودی: ۵۰۰ ریال"));
        assertNull(BankSms.parse("blu", "رندباکس\n۲۰۰ ریال رند شده و در باکس پول خرد نشست."));
        assertNull(BankSms.parse("other", debit.replace("بلو", "بانک ملت")));
        for (String bad : new String[]{
            debit.replace("رند شد", "کارمزد بود"), debit.replace("رند شد", "رند نشد"),
            debit.replace("پرید", "خواهد پرید"), debit.replace("36,543", "+36,543"),
            debit.replace("36,543 ریال", "36,543 تومان"), debit.replace("213,457", "0"),
            debit.replace("پرید", "نشست"), debit.replace("رند شد", "رند شد و ۵۰۰ ریال واریز شد"),
            debit + "\nرمز یکبار مصرف", debit + "\nپرداخت ناموفق", debit + " https://example.org"
        }) assertNull(bad, BankSms.parse("BluBank", bad));
    }

    @Test public void treatsTheBoxCreditAsSavingsAndExtractsOnlyTheBillPurpose() {
        for (String bill : new String[]{"قبض برق", "قبض تلفن ثابت", "قبض آب", "قبض گاز"}) {
            String message = "بلو\nرند‌باکس\nمشتری عزیز، ٢٬٣٧٠٬٠٠٠ ريال بابت " + bill +
                " از حساب شما پرید.\nالبته ۳۰٬۰۰۰ ریال هم رُند شده و در باکس پول خرد نشست.\nموجودی: ۹۹۹٬۰۰۰ ریال";
            BankSms row = BankSms.parse("000", message);
            assertNotNull(row);
            assertEquals("expense", row.kind);
            assertEquals(240000, row.amount, 0);
            assertEquals(3000, row.roundUp, 0);
            assertEquals(bill, row.title);
            assertNull(BankSms.parse("blu", message.replace("باکس پول خرد", "حساب شما")));
            assertNull(BankSms.parse("blu", message.replace("رُند شده", "واریز شده")));
        }
    }

    @Test public void acceptsCompletedInstallmentsWithoutUsingContractOrCounts() {
        String paid = "*بانکداري ديجيتالي پاسارگاد*\nاقساط قرارداد 1234 - تسهیلات نمونه به مبلغ " +
            "56,789,123 ریال از حساب دیجیتال با موفقیت پرداخت گردید.\n" +
            "تعداد اقساط باقی مانده:12\nتعداد اقساط معوق: 0";
        BankSms row = BankSms.parse("000", paid);
        assertNotNull(row);
        assertEquals("pasargad", row.bank);
        assertEquals(5678912.3, row.amount, 0);
        assertEquals("expense", row.kind);
        assertEquals("installment", row.detail);
        assertEquals("Loan installment", row.title);
        assertEquals("", row.last4);
        assertEquals(0, row.roundUp, 0);
        assertEquals("installment", BankSms.parse("BankMellat", "قسط ۹۹٬۰۰۰ تومان پرداخت شد.").detail);
        assertEquals("installment", BankSms.parse("000",
            "بانکداری دیجیتال پاسارگاد\nقسط به مبلغ ۲۵٬۰۰۰ ریال وصول شد").detail);
        for (String status : new String[]{"پرداخت نگردید", "پرداخت نشد", "پرداخت خواهد شد",
                "پرداخت نمایید", "پرداخت نشده است", "پرداخت", "پرداخت ناموفق بود", "باید پرداخت شود"}) {
            assertNull(status, BankSms.parse("000", paid.replace("با موفقیت پرداخت گردید", status)));
        }
        assertNull(BankSms.parse("000", paid.replace("56,789,123 ریال", "")));
        assertNull(BankSms.parse("000", paid.replace("56,789,123", "0")));
        assertNull(BankSms.parse("000", paid.replace("پرداخت گردید", "پرداخت گردید و برگشت خورد")));
        assertNull(BankSms.parse("000", paid + "\nکد تایید پرداخت"));
    }

    @Test public void readsSignedStatementsWithAccountAndTimestampWithoutDisclosingTheAccount() {
        String account = "111.222.33333333.4";
        String statement = account + " +1,200,000,000 09/17_18:42 مانده: 1,245,678,900";
        for (String sender : new String[]{"RQBank", "BankSepah", "B.Pasargad", "B-PASARGAD", "bpasargad"}) {
            BankSms credit = BankSms.parse(sender, statement);
            assertNotNull(credit);
            assertEquals("income", credit.kind);
            assertEquals(120000000, credit.amount, 0);
            assertEquals("", credit.last4);
            assertEquals("", credit.title);
            assertFalse(credit.assumedRial);
            assertNull(credit.detail);
            BankSms debit = BankSms.parse(sender,
                "حساب: ۱۱۱.۲۲۲.۳۳۳۳۳۳۳۳.۴\n− ۱٬۲۰۰٬۲۴۰٬۰۰۰\n۱۴۰۵/۰۹/۱۷ ۱۸:۴۲:۰۱\nمانده: ۱۲۳");
            assertEquals("expense", debit.kind);
            assertEquals(120024000, debit.amount, 0);
            assertEquals(1250, BankSms.parse(sender,
                "123456789123 ١٢٥٠٠+ 9/7_8:02 موجودی: ۱,۰۰۰").amount, 0);
        }
        assertTrue(BankSms.parse("MellatBank", statement).assumedRial);
        assertEquals("mellat", BankSms.parse("B.Mellat", statement).bank);
        assertEquals("melli", BankSms.parse("B.M.I", statement).bank);
        assertNull(BankSms.parse("B.PasargadPromo", statement));
        assertNull(BankSms.parse("B.Unknown", statement));
        BankSms multiline = BankSms.parse("B.Pasargad",
            account + "\n+1,200,000,000\n09/17_18:42\nمانده: 1,245,678,900");
        assertEquals("pasargad", multiline.bank);
        assertEquals("income", multiline.kind);
        assertEquals(120000000, multiline.amount, 0);
        assertFalse(multiline.assumedRial);
        assertEquals(12500, BankSms.parse("B.Pasargad", "واریز ۱۲,۵۰۰ تومان").amount, 0);
        assertEquals(1200000000, BankSms.parse("RQBank",
            statement.replace(" 09/", " تومان 09/")).amount, 0);
        assertNull(BankSms.parse("personal", statement));
        for (String invalid : new String[]{
            statement.replace("+", ""), statement.replace("+", "++"),
            statement.replace("+1,200,000,000", "+0"),
            statement.replace("+1,200,000,000", "+1,200,000,000 -100,000"),
            statement.replace("مانده", "کد تایید"),
            statement.replace("18:42", "27:89"), statement + " لغو شد",
            account + " 09/17_18:42 مانده: 999,999",
            account + " +1,200,000,000 09/17_18:42"
        }) assertNull(invalid, BankSms.parse("RQBank", invalid));
    }

    @Test public void recognizesOnlyTheAmountActuallyDebitedDuringPartialRepayment() {
        String body = "بلو\nعدم بازپرداخت قسط\nمشتری عزیز، 3,456,789 ریال بابت بازپرداخت بدهی وام " +
            "با وثیقه از حساب شما پرید؛ اما به‌دلیل کافی نبودن موجودی حساب، پرداخت خودکار قسط، " +
            "به‌صورت کامل انجام نشد.\nموجودی: 0 ریال\n۰۸:۳۰";
        BankSms payment = BankSms.parse("000", body);
        assertNotNull(payment);
        assertEquals("expense", payment.kind);
        assertEquals(345678.9, payment.amount, 0);
        assertEquals("Partial loan repayment", payment.title);
        assertEquals("partialRepayment", payment.detail);
        assertNull(BankSms.parse("000", body.replace("پرید", "کسر نشد")));
        assertNull(BankSms.parse("000", body.replace("پرید", "برداشت خواهد شد")));
        assertNull(BankSms.parse("000", body.replace("3,456,789", "0")));
        assertNull(BankSms.parse("000", body.replace("3,456,789 ریال", "")));
        assertNull(BankSms.parse("000", body + "\nمبلغ برگشت خورد"));
        assertNull(BankSms.parse("000", body + "\nرمز خرید"));
        assertNull(BankSms.parse("000", body.replace("بلو", "بانک ملت")));
        assertNull(BankSms.parse("blu", "پرداخت خودکار قسط ۳۲۱,۰۰۰ ریال به صورت کامل انجام نشد."));
    }

    @Test public void readsBothPolMessagesWithoutUsingTheAccountOrBalance() {
        BankSms debit = BankSms.parse("000", "*بانک تجارت*  \nحساب: 0000000000000  \n" +
            "برداشت: 80,020,000 ریال  \nاز طريق: سامانه پل (پرداخت لحظه ای)  \nمانده: 901,234,567 ریال");
        BankSms credit = BankSms.parse("000", "بلو\nدریافت پل\n مشتری عزیز، 80,000,000 ریال به حساب شما نشست.\n موجودی: 95,000,000 ریال");
        assertNotNull(debit);
        assertNotNull(credit);
        assertEquals("tejarat", debit.bank);
        assertEquals("pol", debit.detail);
        assertEquals("pol", credit.detail);
        assertEquals("expense", debit.kind);
        assertEquals(8002000, debit.amount, 0);
        assertEquals("", debit.last4);
        assertEquals("blu", credit.bank);
        assertEquals("income", credit.kind);
        assertEquals(8000000, credit.amount, 0);
        assertNull(BankSms.parse("blu", "خرید ۵۰۰۰۰ ریال\nپذیرنده: پل").detail);
        assertNull(BankSms.parse("blu", "دریافت پل\nواریز ناموفق ۲۰۰۰۰ ریال"));
        assertEquals("income", BankSms.parse("Tejarat",
            "واریز: ۵۰۰,۰۰۰ ریال\nاز طریق: سامانه پل (پرداخت لحظه‌ای)").kind);
    }

    @Test public void readsBluAndKeepsOnlyCardSuffix() {
        BankSms sms = BankSms.parse("BluBank", "بلو بانک\nخرید ۱٬۲۵۰٬۰۰۰ ریال\nکارت ****۱۲۳۴\nموجودی: ۵٬۰۰۰٬۰۰۰ ریال\nپذیرنده: نانوایی");
        assertEquals("blu", sms.bank);
        assertEquals("1234", sms.last4);
        assertEquals("نانوایی", sms.title);
        assertEquals(125000, sms.amount, 0);
    }

    @Test public void readsMellatWithArabicCharactersAndNumericSender() {
        BankSms sms = BankSms.parse("00000", "بانك ملت\nبرداشت از حساب ٥٥٥٥\nمبلغ: ٢,٥٠٠,٠٠٠ ريال\nمانده: ١٢,٠٠٠,٠٠٠ ريال\n۰۳۲۵-۱۶۲۰");
        assertEquals("mellat", sms.bank);
        assertEquals(250000, sms.amount, 0);
        assertEquals("", sms.last4);
        assertEquals("", sms.title);
    }

    @Test public void acceptsTomanAndNegativeDebit() {
        assertEquals(52000, BankSms.parse("BankMellat", "-۵۲,۰۰۰ تومان\nمانده: ۸۰۰,۰۰۰").amount, 0);
        assertEquals(2500, BankSms.parse("00000", "بلوبانک\nخرید بلوکارتی\n۲۵،۰۰۰ ریال از کارت شما پرید.").amount, 0);
    }

    @Test public void ignoresCodesFailedPurchasesAndOtherMessages() {
        for (String body : new String[]{
            "رمز پویای خرید مبلغ ۲۰۰۰۰ ریال", "کد تایید پرداخت", "خرید ناموفق ۱۲۰۰۰ ریال",
            "خرید ۲۰۰۰۰ ریال برگشت خورد",
            "موجودی قابل برداشت ۷۵۰,۰۰۰ ریال", "افزایش موجودی", "خرید https://example.com",
            "واریز برای خرید ۶۰۰ ریال", "خرید لغو شد", "پیشنهاد امروز"
        }) assertNull(body, BankSms.parse("BluBank", body));
        assertNull(BankSms.parse("personal", "برداشت ۱۰۰۰۰۰ ریال از بانک ملت"));
        assertNull(BankSms.parse("OtherBank", "بانک دیگر\nخرید ۶۰۰ ریال"));
    }

    @Test public void skipsMessagesWithoutOnePositiveDebitAmount() {
        assertNull(BankSms.parse("mellat", "برداشت از حساب 5555\nبه کارت 1234\nمانده ۳,۰۰۰,۰۰۰ ریال"));
        assertNull(BankSms.parse("blu", "پرداخت ۹۰۰۰ ریال و ۱۰۰۰ ریال کارمزد"));
        assertNull(BankSms.parse("blu", "پرداخت ۱۲,۰۰۰\nمانده ۶۰۰۰۰ ریال"));
        assertNull(BankSms.parse("blu", "امکان خرید با بلو"));
        assertNull(BankSms.parse("mellat", "برداشت ۰ ریال\nموجودی ۹۹۰۰۰ ریال"));
    }

    @Test public void neverUsesTheDestinationAsTheSourceCard() {
        BankSms sms = BankSms.parse("mellat", "برداشت ۴۰,۰۰۰ ریال\nبه کارت 1234\nمانده ۳,۰۰۰,۰۰۰ ریال");
        assertEquals(4000, sms.amount, 0);
        assertEquals("", sms.last4);
    }

    @Test public void readsIncomeWithoutUsingTheSenderCardOrBalance() {
        BankSms row = BankSms.parse("BluBank", "واریز ۲۵,۰۰۰ ریال از کارت 1234 به کارت 4321\nقابل برداشت ۵۰,۰۰۰ ریال\nواریزکننده: نمونه");
        assertEquals("income", row.kind);
        assertEquals("4321", row.last4);
        assertEquals(2500, row.amount, 0);
        assertEquals("نمونه", row.title);
        assertEquals("", BankSms.parse("blu", "واریز ۱۰۰۰ تومان از کارت ۵۶۷۸").last4);
        assertEquals("income", BankSms.parse("blu", "۱۳۵٬۰۰۰ تومان به حسابت نشست").kind);
    }

    @Test public void readsNamedSendersAndPersianBankHeadersInBothDirections() {
        String[][] fixtures = {
            {"sepah", "BankSepah", "بانک سپه"},
            {"resalat", "RQBank", "بانک قرض‌الحسنه رسالت"},
            {"mellat", "MellatBank", "بانك ملت"},
            {"melli", "BMI", "بانک ملی ایران"},
            {"pasargad", "BankPasargad", "پاسارگاد"},
            {"tobank", "ToBank", "توبانک"},
            {"wepod", "WePod", "وی‌پاد"},
            {"blu", "BluBank", "بلو بانک"},
            {"hibank", "HiBank", "های بانک"},
            {"saderat", "BankSaderat", "بانک صادرات ایران"},
            {"tejarat", "Tejarat", "بانک تجارت"},
            {"saman", "SamanBank", "بانک سامان"},
        };
        for (String[] f : fixtures) {
            BankSms debit = BankSms.parse(f[1], "خرید ۹۸۷,۶۵۰ ريال\nمانده ۲۲,۰۰۰ ریال");
            assertNotNull(f[1], debit);
            assertEquals(f[0], debit.bank);
            assertEquals("expense", debit.kind);
            assertEquals(98765, debit.amount, 0);
            BankSms credit = BankSms.parse("0000", f[2] + "\nبستانکار ۲۷٬۰۰۰ تومان\nموجودی ۳۳٬۰۰۰ تومان");
            assertNotNull(f[2], credit);
            assertEquals(f[0], credit.bank);
            assertEquals("income", credit.kind);
            assertEquals(27000, credit.amount, 0);
            assertNull(BankSms.parse(f[1], "واریز\nمانده ۴۰,۰۰۰ ریال"));
            assertNull(BankSms.parse(f[1], "کد تایید واریز ۹۹۰,۰۰۰ ریال"));
        }
    }

    @Test public void defaultsConfirmedBanksToRialsOnlyWhenUnitIsMissing() {
        for (String header : new String[]{"بانک سپه\n", "بانک قرض‌الحسنه رسالت\n", "بانک پاسارگاد\n"}) {
            BankSms debit = BankSms.parse("000", header + "برداشت:۱۲۳,۰۰۰-\nمانده:۹۰۰,۰۰۰");
            assertEquals("expense", debit.kind);
            assertEquals(12300, debit.amount, 0);
            assertFalse(debit.assumedRial);

            BankSms credit = BankSms.parse("000", header + "۷۵۰,۰۰۰+\nمانده ۸۵۰,۰۰۰");
            assertEquals("income", credit.kind);
            assertEquals(75000, credit.amount, 0);
            assertFalse(credit.assumedRial);

            BankSms toman = BankSms.parse("000", header + "واریز ۲۵,۰۰۰ تومان");
            assertEquals(25000, toman.amount, 0);
            assertFalse(toman.assumedRial);
            assertNull(BankSms.parse("000", header + "برداشت از حساب\nمانده:۹۰۰,۰۰۰"));
        }
    }

    @Test public void marksCompactAmountsForReviewAndRejectsAmbiguity() {
        BankSms row = BankSms.parse("BMI", "برداشت:۱۲۳,۰۰۰-\nمانده:۹۰۰,۰۰۰\n۰۳۲۵-۱۶۲۰");
        assertTrue(row.assumedRial);
        assertEquals(12300, row.amount, 0);
        assertEquals("expense", row.kind);
        assertEquals("income", BankSms.parse("BankMellat", "۷۵۰,۰۰۰+\nمانده ۸۵۰,۰۰۰").kind);
        assertEquals("income", BankSms.parse("sepah", "+۵۰۰ ریال\nمانده ۱۰۰۰ ریال").kind);
        for (String body : new String[]{"برداشت:1234\nمانده ۲۰۰۰۰۰", "واریز ۰ ریال", "خرید +۲۰۰۰ ریال",
            "واریز ۴۰,۰۰۰ ریال و ۵۰۰ ریال کارمزد", "واریز نشد ۸۰۰۰ ریال", "کارت 1234\nمانده ۴۰۰۰ ریال",
            "واریز ۸۰,۰۰۰ ریال https://example.org", "سقف خرید ۲۰۰۰۰ ریال", "رمز واریز ۱۲۰۰۰ ریال",
            "برداشت ۱۲.۳۴۵ ریال", "حساب ۱۲۳,۰۰۰\nمانده ۴۰۰۰ ریال", "واریز:۲۰,۰۰۰+"})
            assertNull(body, BankSms.parse("BankMelli", body));
    }

    @Test public void unknownBankRequiresFullHeadingUnitAndBalance() {
        String header = "بانک نمونه\n";
        BankSms row = BankSms.parse("000", header + "واریز ۳۰۰,۰۰۰ ریال\nمانده: ۱۲۰,۰۰۰,۰۰۰ ریال");
        assertEquals("other", row.bank);
        assertEquals("income", row.kind);
        assertEquals(30000, row.amount, 0);
        assertNull(BankSms.parse("000", header + "برداشت ۹۰,۰۰۰ ریال"));
        assertNull(BankSms.parse("000", header + "برداشت:۹۰,۰۰۰-\nمانده:۴۰۰۰۰۰"));
        assertNull(BankSms.parse("000", "نمونه\nبرداشت ۱۲۰,۰۰۰ ریال\nمانده:۹۰,۰۰۰ ریال"));
        assertNull(BankSms.parse("000", "بانک ملی ایران\nبرداشت:۱۲,۰۰۰-\nمانده نامشخص"));
    }
}
