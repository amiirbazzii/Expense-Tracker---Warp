package dev.spendly.app;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Only these fields are eligible to leave the SMS reader. Amounts are in toman. */
final class BankSms {
    final String bank;
    final String kind;
    final double amount; // Total debit, including any round-up.
    final double roundUp;
    final boolean assumedRial;
    final String detail;
    final String last4;
    final String title;
    private final BankDirectory institution;

    private BankSms(BankDirectory bank, boolean credit, double amount, boolean assumedRial,
                    String last4, String title, String detail, double roundUp) {
        this.institution = bank;
        this.bank = bank.key;
        this.kind = credit ? "income" : "expense";
        this.amount = amount;
        this.roundUp = roundUp;
        this.assumedRial = assumedRial;
        this.detail = detail;
        this.last4 = last4;
        this.title = title;
    }

    BankSms withRefund(String merchant) {
        return new BankSms(institution, true, amount, false, last4, merchant, "refund", 0);
    }

    // Refunds are credits while matching receipts, then reduce spending in the ledger.
    String reviewKind() {
        return "refund".equals(detail) ? "expense" : kind;
    }

    String cardLabel(boolean fa) {
        // Only the directory name and the direction-specific card suffix are safe to display.
        String label = fa ? institution.persianName : institution.displayName;
        if (institution == BankDirectory.OTHER && "refund".equals(detail)) {
            label = last4.isEmpty() ? "" : fa ? "کارت" : "Card";
        }
        return last4.isEmpty() ? label : label + " • " + last4;
    }

    private static final Pattern SPACES = Pattern.compile("[ \\t]+");
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    static String normalize(String text) {
        StringBuilder normalized = new StringBuilder();
        for (char c : text.toCharArray()) {
            if (Character.isDigit(c)) normalized.append(Character.digit(c, 10));
            else if (c == 'ي' || c == 'ى') normalized.append('ی');
            else if (c == 'ك') normalized.append('ک');
            else if (c == '−' || c == '–' || c == '－') normalized.append('-');
            else if (c == '＋') normalized.append('+');
            else if (c == '٬' || c == '،') normalized.append(',');
            else if (c == '\u200c' || Character.isSpaceChar(c)) normalized.append(' ');
            else if (c == '\r') normalized.append('\n');
            else if (c == '\u0640' || (c >= '\u064b' && c <= '\u065f')) continue;
            else if (Character.getType(c) != Character.FORMAT) normalized.append(c);
        }
        return SPACES.matcher(normalized).replaceAll(" ").trim();
    }

    private static final Pattern IGNORE = Pattern.compile(
        "رمز(?!د)|کد ?(?:تایید|تأیید|ورود|فعال|امنیتی|اعتبار)|otp|pin\\b|https?://|www\\.|ناموفق|لغو|نشد|ناکام|خطا|برگشت|عودت|ابطال|نامعتبر|مسدود|تلاش برای|درخواست (?:خرید|برداشت|پرداخت|واریز)|در انتظار|برای دریافت|جهت دریافت|سررسید|یادآوری|لطفا|فرصت|جشنواره|تخفیف|سقف (?:خرید|برداشت|انتقال)|واریز کنید|پرداخت کنید",
        Pattern.CASE_INSENSITIVE);
    private static final Pattern DEBIT = Pattern.compile(
        "برداشت|خرید|(?<!باز)پرداخت|بدهکار|کسر شد|کسر از|پرید|کم شد|کاهش یافت|انتقال به");
    private static final Pattern CREDIT = Pattern.compile(
        "واریز|بستانکار|دریافت وجه|دریافت مبلغ|افزایش یافت|نشست|اضافه شد|به حساب شما آمد|دریافت از");
    private static final Pattern TRANSFER = Pattern.compile("انتقال وجه|کارت به کارت");
    private static final Pattern POL = Pattern.compile(
        "(?:دریافت|ارسال|انتقال|واریز|برداشت|حواله|سامانه) +پل(?![\\p{L}\\d])");
    private static final Pattern BLU_LOAN_DEBIT = Pattern.compile(
        "\\s*بابت بازپرداخت (?:بدهی )?(?:وام|قسط)[^\\n؛.\\d]{0,48} از حساب شما پرید(?=[\\s؛,.]|$)");
    private static final Pattern INCOMPLETE_INSTALLMENT = Pattern.compile(
        "پرداخت (?:خودکار )?قسط[ ,]*به ?صورت کامل انجام نشد");
    private static final Pattern INSTALLMENT = Pattern.compile("(?<!\\p{L})(?:قسط|اقساط)(?!\\p{L})");
    private static final Pattern PAID = Pattern.compile(
        "(?:(?:باز ?پرداخت|پرداخت|وصول|تسویه|برداشت|کسر) (?:با موفقیت )?(?:انجام )?(?:گردید|شد|شده است|گردیده است)" +
        "|از حساب شما پرید)(?!\\p{L})");
    private static final Pattern NOT_PAID = Pattern.compile(
        "نگردید|انجام نشد|موفق نبود|عدم (?:باز ?پرداخت|پرداخت|وصول|برداشت)|پرداخت نشده|خواهد شد|پرداخت نمایید|باید پرداخت");
    // Only combine a second monetary value if it is explicitly the change
    // saved by Blu after a completed withdrawal. The box credit isn't income.
    private static final Pattern ROUND_DEBIT = Pattern.compile(
        "از (?:حساب|کارت)(?: شما|تان)? (?:پرید|برداشت شد|کسر شد|کم شد)[.!,؛ ]*(?:و ?)?(?:(?:البته|همچنین)[ ,]*)?$");
    private static final String ROUND_ACTION = "(?:هم )?رند ?(?:شد|شده)(?: است)?";
    private static final Pattern ONLY_SAVINGS = Pattern.compile("\\s*" + ROUND_ACTION);
    private static final Pattern ROUND_SAVINGS = Pattern.compile(
        ROUND_ACTION + "(?:[ ,]+(?:و )?(?:در|به) (?:رند ?باکس|باکس(?: پول ?خرد)?)" +
        "(?: شما)? (?:نشست|واریز شد|منتقل شد|ذخیره شد))?[.!,؛ ]*");
    private static final Pattern BILL = Pattern.compile(
        "(?:بابت|برای) (?:پرداخت )?(قبض [\\p{L} ]{2,40}?) از (?:حساب|کارت)");
    private static final Pattern BALANCE = Pattern.compile("مانده|موجودی|قابل برداشت|باقی ?مانده|اعتبار باقی");
    private static final Pattern BALANCE_VALUE = Pattern.compile(
        "(?:مانده|موجودی|قابل برداشت)(?: حساب| کارت)?\\s*[:=：]?\\s*[+-]?\\d");
    private static final String NUMBER = "(\\d{1,3}(?:,\\d{3}){1,4}|\\d{1,15})";
    private static final Pattern MONEY = Pattern.compile(
        "(?:(?<![\\d,./])|(?<=\\p{L},))([+-]?) *" + NUMBER + " *([+-]?)\\s*(ریال|﷼|تومان|تومن|irr)(?![a-z])",
        Pattern.CASE_INSENSITIVE);
    // Compact statements must also have a separate balance. Bare numbers aren't amounts.
    private static final Pattern COMPACT = Pattern.compile(
        "(?m)^ *(?:(برداشت|واریز|بدهکار|بستانکار|خرید|مبلغ) *[:=] *)?([+-]?) *" +
        NUMBER + " *([+-]?) *$");
    // Some banks put an account, signed amount and timestamp all on one
    // line. Match the complete layout so account/date digits cannot be money.
    private static final Pattern STAMPED = Pattern.compile(
        "^(?:[^\\d+\\-\\n]{1,48}\\n\\s*)?" +
        "(?:(?:(?:شماره )?حساب *[:：]? *)?(?:\\d{1,16}(?:\\.\\d{1,16}){2,4}|\\d{6,24})\\s+)?" +
        "([+-]?) *" + NUMBER + " *([+-]?)\\s+" +
        "(?:\\d{2,4}/)?(?:0?[1-9]|1[0-2])/(?:0?[1-9]|[12]\\d|3[01])" +
        "[\\s_]+(?:[01]?\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?\\s*$");
    private static final Pattern SOURCE = cardPattern("از", "مبدا|مبدأ");
    private static final Pattern DESTINATION = cardPattern("به", "مقصد");
    private static Pattern cardPattern(String prefix, String qualifier) {
        return Pattern.compile("(?:^|\\n *|" + prefix + " +)(?:شماره *)?کارت(?: +(?:" + qualifier +
            "))?[ :*•.xX-]*(?:\\d{6}[*.xX•-]+|\\d{12})?(\\d{4})(?![\\d*•.xX-])");
    }
    private static final Pattern MERCHANT = Pattern.compile(
        "(?m)^ *(?:نام )?(?:پذیرنده|فروشگاه|بابت) *[:：] *([\\p{L} ._-]{2,48})$");
    private static final Pattern PAYER = Pattern.compile(
        "(?m)^ *(?:نام )?(?:واریز ?کننده|فرستنده|مبدأ|مبدا|بابت) *[:：] *([\\p{L} ._-]{2,48})$");

    private static final Pattern REFUND = Pattern.compile(
        "بازگردانده|برگردانده|باز ?گشت وجه|بازپرداخت (?:وجه|سفارش)|مرجوعی|استرداد|برگشت (?:وجه|خرید)|عودت");
    private static final Pattern RETURNED = Pattern.compile(
        "(?:بازگردانده|برگردانده|مسترد|عودت داده|عودت|بازپرداخت|واریز|برگشت داده) (?:شد|گردید|شده است)(?!\\p{L})|نشست(?!\\p{L})");
    private static final Pattern FUTURE = Pattern.compile(
        "خواهد|درخواست|در حال|در انتظار|تا (?:حداکثر )?\\d+ (?:ساعت|روز)|نگردید|به زودی|پیگیری کنید|در صورت|نشده|عدم ");
    private static final Pattern DIGIKALA = Pattern.compile("^(?:[«*\\[] *)?(?:دیجی ?کالا|digikala)(?!\\p{L})", Pattern.CASE_INSENSITIVE);

    // An order cancellation or a promised return is not a completed credit.
    private static BankSms refund(BankDirectory bank, String entry, String text) {
        String line = WHITESPACE.matcher(entry).replaceAll(" ");
        if (!RETURNED.matcher(line).find() || FUTURE.matcher(line).find() ||
                IGNORE.matcher(text.replace("برگشت وجه", "").replace("برگشت خرید", "")
                    .replace("عودت", "")).find()) return null;
        boolean merchant = bank == null;
        boolean digikala = DIGIKALA.matcher(text).find();
        if (merchant && (!line.contains("سفارش") ||
                !(line.contains("به کارت") || line.contains("به حساب")) ||
                (!digikala && !line.contains("پیگیری بازپرداخت")))) return null;
        if (!merchant && (bank == BankDirectory.OTHER || !line.contains("به حساب") &&
                !line.contains("به کارت") && !line.contains("واریز") && !line.contains("بستانکار"))) return null;
        Matcher money = MONEY.matcher(entry);
        if (!money.find()) return null;
        String signs = money.group(1) + money.group(3);
        if (!signs.isEmpty() && !signs.equals("+")) return null;
        double amount = Long.parseLong(money.group(2).replace(",", "")) /
            (money.group(4).startsWith("ت") ? 1d : 10d);
        if (amount <= 0 || money.find()) return null;
        Matcher card = DESTINATION.matcher(entry);
        return new BankSms(merchant ? BankDirectory.OTHER : bank, true, amount, false,
            card.find() ? card.group(1) : "", digikala ? "Digikala" : merchant ? "Store refund" : "Refund",
            "refund", 0);
    }

    static BankSms parse(String sender, String body) {
        if (body == null || body.length() > 2000) return null;
        String text = normalize(body);
        BankDirectory bank = BankDirectory.identify(normalize(sender == null ? "" : sender), text);
        return parseNormalized(bank, text);
    }

    static BankSms parseNormalized(BankDirectory bank, String text) {
        boolean refund = REFUND.matcher(text).find();
        if (bank == null && !refund) return null;
        Matcher balance = BALANCE.matcher(text);
        boolean hasBalance = balance.find();
        String entry = hasBalance ? text.substring(0, balance.start()) : text;
        if (refund) return refund(bank, entry, text);
        boolean pol = POL.matcher(entry).find();
        Matcher money = MONEY.matcher(entry);
        boolean unitMissing = !money.find();
        // Blu reports a real debit and a failed *full* installment in one SMS.
        // Exempt only this failure clause, keeping all other rejection checks.
        Matcher incomplete = INCOMPLETE_INSTALLMENT.matcher(text);
        boolean partial = bank == BankDirectory.BLU && !unitMissing
            && BLU_LOAN_DEBIT.matcher(entry).region(money.end(), entry.length()).lookingAt()
            && incomplete.find(money.end());
        String checked = partial ? text.substring(0, incomplete.start()) + text.substring(incomplete.end()) : text;
        if (IGNORE.matcher(checked).find()) return null;
        if (bank == BankDirectory.OTHER && (unitMissing || !BALANCE_VALUE.matcher(text).find())) return null;
        String number, signs;
        boolean toman = false;
        long roundUp = 0;
        if (unitMissing) {
            if (!hasBalance || !BALANCE_VALUE.matcher(text).find()) return null;
            Matcher stamped = STAMPED.matcher(entry);
            if (stamped.matches()) {
                number = stamped.group(2);
                signs = stamped.group(1) + stamped.group(3);
                if (signs.length() != 1) return null;
            } else {
                Matcher compact = COMPACT.matcher(entry);
                if (!compact.find()) return null;
                number = compact.group(3);
                signs = compact.group(2) + compact.group(4);
                if (signs.isEmpty() && (compact.group(1) == null || !number.contains(","))) return null;
                if (compact.group(1) == null && !number.contains(",")) return null;
                if (compact.find()) return null;
            }
        } else {
            number = money.group(2);
            signs = money.group(1) + money.group(3);
            toman = money.group(4).startsWith("ت");
            int firstEnd = money.end();
            if (bank == BankDirectory.BLU && ONLY_SAVINGS.matcher(entry).region(firstEnd, entry.length()).lookingAt()) return null;
            if (money.find()) {
                if (bank != BankDirectory.BLU || pol || partial || !money.group(1).isEmpty()
                        || !money.group(3).isEmpty() || toman != money.group(4).startsWith("ت")) return null;
                String gap = WHITESPACE.matcher(entry.substring(firstEnd, money.start())).replaceAll(" ");
                String tail = WHITESPACE.matcher(entry.substring(money.end()).trim()).replaceAll(" ");
                if (!ROUND_DEBIT.matcher(gap).find() || !ROUND_SAVINGS.matcher(tail).matches()) return null;
                roundUp = Long.parseLong(money.group(2).replace(",", ""));
                if (roundUp <= 0) return null;
                entry = entry.substring(0, money.start());
            }
        }
        if (signs.length() > 1) return null;
        // The expanded name of POL contains the word "payment" even on credits.
        boolean debit = DEBIT.matcher(pol ? entry.replace("پرداخت لحظه ای", "") : entry).find();
        boolean credit = CREDIT.matcher(entry).find();
        boolean installment = !partial && INSTALLMENT.matcher(entry).find();
        if (installment) {
            String statement = WHITESPACE.matcher(entry).replaceAll(" ");
            if (!PAID.matcher(statement).find() || NOT_PAID.matcher(statement).find()) return null;
            debit = true;
        }
        debit |= signs.equals("-");
        credit |= signs.equals("+");
        if (!credit && !debit) debit = TRANSFER.matcher(entry).find();
        if (credit == debit) return null;

        // Add the integer amounts in their original unit before converting to toman.
        long principal = Long.parseLong(number.replace(",", ""));
        double unitsPerToman = toman ? 1 : 10;
        double amount = (principal + roundUp) / unitsPerToman;
        if (principal <= 0 || amount >= 1e15) return null;
        Matcher card = (credit ? DESTINATION : SOURCE).matcher(entry);
        Matcher title = (credit ? PAYER : MERCHANT).matcher(text);
        // Only confirmed bank defaults can participate in matching without a unit.
        boolean assumedRial = unitMissing && bank != BankDirectory.SEPAH
            && bank != BankDirectory.RESALAT && bank != BankDirectory.PASARGAD;
        String label = title.find() ? title.group(1).trim() : "";
        String detail = pol ? "pol" : null;
        if (partial || installment) {
            label = partial ? "Partial loan repayment" : "Loan installment";
            detail = partial ? "partialRepayment" : "installment";
        } else if (!credit) {
            Matcher bill = BILL.matcher(WHITESPACE.matcher(entry).replaceAll(" "));
            if (bill.find()) label = bill.group(1).trim();
        }
        return new BankSms(bank, credit, amount, assumedRial, card.find() ? card.group(1) : "",
            label, detail, roundUp / unitsPerToman);
    }
}
