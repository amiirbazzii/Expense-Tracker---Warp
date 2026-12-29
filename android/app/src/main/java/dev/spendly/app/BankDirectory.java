package dev.spendly.app;

import java.util.Locale;
import java.util.regex.Pattern;

/** Match a named sender or a bank heading, never a bank mentioned in the narrative. */
enum BankDirectory {
    BLU("Blu", "بلو", "بلو", "blubank|blu"),
    MELLAT("Mellat", "ملت", "ملت", "mellat"),
    SEPAH("Sepah", "سپه", "سپه", "sepah"),
    RESALAT("Resalat", "رسالت", "(?:قرض ?الحسنه )?رسالت", "resalat|rqbank"),
    MELLI("Melli", "ملی", "ملی(?: ایران)?", "melli|bmi"),
    PASARGAD("Pasargad", "پاسارگاد", "پاسارگاد", "pasargad|bpasargad|bpi"),
    TOBANK("Tobank", "تو بانک", "تو ?بانک", "tobank"),
    WEPOD("Wepod", "ویپاد", "وی ?پاد", "wepod|wipod|vipad"),
    HIBANK("HiBank", "های بانک", "های ?بانک", "hibank|highbank"),
    SADERAT("Saderat", "صادرات", "صادرات(?: ایران)?", "saderat|bsi"),
    TEJARAT("Tejarat", "تجارت", "تجارت", "tejarat"),
    SAMAN("Saman", "سامان", "سامان", "saman|sb24"),
    REFAH("Refah", "رفاه", "رفاه(?: کارگران)?", "refah"),
    MASKAN("Maskan", "مسکن", "مسکن", "maskan"),
    KESHAVARZI("Keshavarzi", "کشاورزی", "کشاورزی", "keshavarzi|bki"),
    MEHR("Mehr Iran", "مهر ایران", "(?:(?:قرض ?الحسنه )?مهر ایران|مهرایران)", "mehriran|qmb"),
    PARSIAN("Parsian", "پارسیان", "پارسیان", "parsian"),
    EGHTESAD("Eghtesad Novin", "اقتصاد نوین", "اقتصاد ?نوین", "eghtesadnovin|enbank"),
    SHAHR("Shahr", "شهر", "شهر", "shahr"),
    GARDESHGARI("Gardeshgari", "گردشگری", "گردشگری", "gardeshgari|tourismbank"),
    KHAVARMIANEH("Middle East", "خاورمیانه", "خاور ?میانه", "khavarmianeh|middleeastbank"),
    BANKINO("Bankino", "بانکینو", "بانکینو", "bankino"),
    SINA("Sina", "سینا", "سینا", "sina"),
    SARMAYEH("Sarmayeh", "سرمایه", "سرمایه", "sarmayeh"),
    AYANDEH("Ayandeh", "آینده", "آینده", "ayandeh"),
    DAY("Day", "دی", "دی", "daybank|bankday"),
    IRANZAMIN("Iran Zamin", "ایران زمین", "ایران ?زمین", "iranzamin|izbank"),
    POSTBANK("Post Bank", "پست بانک", "پست ?بانک(?: ایران)?", "postbank"),
    KARAFARIN("Karafarin", "کارآفرین", "کارآفرین", "karafarin"),
    SANAT("Sanat va Madan", "صنعت و معدن", "صنعت و معدن", "sanatvamadan|bim"),
    TAAVON("Tosee Taavon", "توسعه تعاون", "توسعه تعاون", "ttbank"),
    EXPORT("Tosee Saderat", "توسعه صادرات", "توسعه صادرات(?: ایران)?", "edbi"),
    MELAL("Melal", "ملل", "(?:موسسه اعتباری )?ملل", "melal"),
    IRANVENEZUELA("Iran Venezuela", "ایران و ونزوئلا", "(?:مشترک )?ایران و ونزوئلا", "ivbb"),
    SEPINO("Sepino", "سپینو", "سپینو", "sepino"),
    ABANK("Abank", "آبانک", "آبانک", "abank"),
    OMIDBANK("Omidbank", "امید بانک", "امید ?بانک", "omidbank"),
    BAJET("Bajet", "باجت", "باجت", "bajet"),
    OTHER;

    // A new bank can use the same statement format. Require a standalone
    // Persian heading and never send an unrecognized name to the web view.
    BankDirectory() {
        displayName = "Other bank";
        persianName = "بانک دیگر";
        sender = Pattern.compile("(?!)");
        header = Pattern.compile("^بانک [آ-ی]{2,20}(?: [آ-ی]{1,20}){0,4} *\\n");
    }

    final String key = name().toLowerCase(Locale.ROOT);
    final String displayName;
    final String persianName;
    private final Pattern sender;
    private final Pattern header;

    BankDirectory(String displayName, String persianName, String persian, String latin) {
        this.displayName = displayName;
        this.persianName = persianName;
        String prefix = "بانک(?: *داری (?:دیجیتالی?|الکترونیکی?)(?: بانک)?)? *";
        String fa = "(?:" + prefix + ")?(?:" + persian + ")(?: *بانک)?";
        String en = "(?:bank *)?(?:" + latin + ")(?: *bank)?";
        sender = Pattern.compile(fa + "|" + en);
        // Short common words such as دی and شهر need the full bank prefix in prose.
        String named = key.equals("blu") || key.equals("wepod") || key.equals("hibank")
            || key.equals("tobank") ? fa : prefix + "(?:" + persian + ")";
        header = Pattern.compile("^[\\s*«\\[(]*(?:(?:" + fa + "|" + en +
            ")(?=[ \\t]*(?:[\\n:،»\\])*|-]|$))|(?:" + named + "|" + en + ")(?=\\s))");
    }

    private static final Pattern SEPARATOR = Pattern.compile("[ ._-]");
    private static final Pattern ABBREVIATION = Pattern.compile("^b[ ._-]+[a-z]");

    static BankDirectory identify(String address, String body) {
        // Some banks abbreviate "Bank" in their sender, e.g. B.Pasargad.
        // The remaining name must still match a listed sender in full.
        if (!address.isEmpty() && Character.isLetter(address.charAt(0))) {
            String lower = address.toLowerCase(Locale.ROOT);
            String from = SEPARATOR.matcher(lower).replaceAll("");
            String shortName = ABBREVIATION.matcher(lower).find() ? from.substring(1) : null;
            for (BankDirectory bank : values()) {
                if (bank.sender.matcher(from).matches() ||
                        (shortName != null && bank.sender.matcher(shortName).matches())) return bank;
            }
        }
        if (body.isEmpty() || Character.isDigit(body.charAt(0))) return null;
        String heading = body.toLowerCase(Locale.ROOT);
        for (BankDirectory bank : values()) {
            if (bank.header.matcher(heading).find()) return bank;
        }
        return null;
    }
}
