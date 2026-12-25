package dev.spendly.app;

import java.util.Locale;
import java.util.regex.Pattern;

/** Match a named sender or a bank heading, never a bank mentioned in the narrative. */
enum BankDirectory {
    BLU("بلو", "blubank|blu"),
    MELLAT("ملت", "mellat"),
    SEPAH("سپه", "sepah"),
    RESALAT("(?:قرض ?الحسنه )?رسالت", "resalat|rqbank"),
    MELLI("ملی(?: ایران)?", "melli|bmi"),
    PASARGAD("پاسارگاد", "pasargad|bpasargad|bpi"),
    TOBANK("تو ?بانک", "tobank"),
    WEPOD("وی ?پاد", "wepod|wipod|vipad"),
    HIBANK("های ?بانک", "hibank|highbank"),
    SADERAT("صادرات(?: ایران)?", "saderat|bsi"),
    TEJARAT("تجارت", "tejarat"),
    SAMAN("سامان", "saman|sb24"),
    REFAH("رفاه(?: کارگران)?", "refah"),
    MASKAN("مسکن", "maskan"),
    KESHAVARZI("کشاورزی", "keshavarzi|bki"),
    MEHR("(?:(?:قرض ?الحسنه )?مهر ایران|مهرایران)", "mehriran|qmb"),
    PARSIAN("پارسیان", "parsian"),
    EGHTESAD("اقتصاد ?نوین", "eghtesadnovin|enbank"),
    SHAHR("شهر", "shahr"),
    GARDESHGARI("گردشگری", "gardeshgari|tourismbank"),
    KHAVARMIANEH("خاور ?میانه", "khavarmianeh|middleeastbank"),
    BANKINO("بانکینو", "bankino"),
    SINA("سینا", "sina"),
    SARMAYEH("سرمایه", "sarmayeh"),
    AYANDEH("آینده", "ayandeh"),
    DAY("دی", "daybank|bankday"),
    IRANZAMIN("ایران ?زمین", "iranzamin|izbank"),
    POSTBANK("پست ?بانک(?: ایران)?", "postbank"),
    KARAFARIN("کارآفرین", "karafarin"),
    SANAT("صنعت و معدن", "sanatvamadan|bim"),
    TAAVON("توسعه تعاون", "ttbank"),
    EXPORT("توسعه صادرات(?: ایران)?", "edbi"),
    MELAL("(?:موسسه اعتباری )?ملل", "melal"),
    IRANVENEZUELA("(?:مشترک )?ایران و ونزوئلا", "ivbb"),
    SEPINO("سپینو", "sepino"),
    ABANK("آبانک", "abank"),
    OMIDBANK("امید ?بانک", "omidbank"),
    BAJET("باجت", "bajet"),
    OTHER;

    // A new bank can use the same statement format. Require a standalone
    // Persian heading and never send an unrecognized name to the web view.
    BankDirectory() {
        sender = Pattern.compile("(?!)");
        header = Pattern.compile("^بانک [آ-ی]{2,20}(?: [آ-ی]{1,20}){0,4} *\\n");
    }

    final String key = name().toLowerCase(Locale.ROOT);
    private final Pattern sender;
    private final Pattern header;

    BankDirectory(String persian, String latin) {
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
