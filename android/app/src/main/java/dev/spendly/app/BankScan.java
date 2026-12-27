package dev.spendly.app;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** One inbox snapshot, populated newest first on the reader thread. */
final class BankScan {
    private static final int CACHE_LIMIT = 1024;
    private static final Pattern NUMERIC = Pattern.compile("\\+?\\d{3,20}");
    private static final Pattern ACCOUNT = Pattern.compile(
        "(?m)^ *(?:(?:شماره )?حساب *[:：]? *)?(\\d{1,16}(?:\\.\\d{1,16}){2,4}|\\d{8,24})(?=\\s|$)");
    private static final Pattern REFERENCE = Pattern.compile(
        "(?:کد|شماره|شناسه) (?:پیگیری|مرجع)(?: (?:بازپرداخت|تراکنش|پرداخت))?\\s*[:：]?\\s*(\\d{6,24})(?!\\d)");
    private static final Pattern ORDER = Pattern.compile(
        "(?:شماره |کد |شناسه )?سفارش(?: (?:شماره|کد|با شماره))?\\s*[:：#-]?\\s*(\\d{3,24})(?!\\d)");
    private static final Pattern TIMED = Pattern.compile("\\d{1,2}:\\d{2}");
    private static final long DAY = 86_400_000L;

    // Only derived fields and local fingerprints survive the scan. Negative
    // results are cached too. The next snapshot drops deleted or expired rows.
    static final class Cache {
        private Map<String, Parsed> recent = Collections.emptyMap();
    }

    private static final class Parsed {
        final String fingerprint, sender, account, reference, order;
        final BankDirectory bank;
        final BankSms row;
        final boolean timed;

        Parsed(String fingerprint, String sender, String account, String reference, String order,
               BankDirectory bank, BankSms row, boolean timed) {
            this.fingerprint = fingerprint;
            this.sender = sender;
            this.account = account;
            this.reference = reference;
            this.order = order;
            this.bank = bank;
            this.row = row;
            this.timed = timed;
        }
    }

    static final class Suggestion {
        final String id;
        final long date;
        final List<String> copies = new ArrayList<>();
        String reference, order;

        List<String> receiptKeys() {
            List<String> keys = new ArrayList<>(2);
            if (reference != null) keys.add("r:" + reference);
            if (order != null) keys.add("o:" + order);
            return keys;
        }
        BankSms row;
        boolean handled;
        private final Parsed parsed;
        private String unresolved;

        Suggestion(String id, long date, Parsed parsed, boolean handled, String unresolved) {
            this.id = id;
            this.date = date;
            this.parsed = parsed;
            this.reference = parsed.reference;
            this.order = parsed.order;
            this.row = parsed.row;
            this.handled = handled;
            this.unresolved = unresolved;
        }

        void absorb(Suggestion other) {
            if (reference == null) reference = other.reference;
            if (order == null) order = other.order;
            copies.add(other.id);
            copies.addAll(other.copies);
            handled |= other.handled;
            other.handled = true;
        }
    }

    private final Cache cache;
    private final Map<String, Parsed> next = new HashMap<>();
    private final List<Suggestion> entries = new ArrayList<>();
    private final Map<String, BankDirectory> senders = new HashMap<>(), accounts = new HashMap<>();
    private final MessageDigest digest;

    BankScan(Cache cache) {
        this.cache = cache;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }

    private String fingerprint(String value) {
        return Base64.getEncoder().encodeToString(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
    }

    private String field(Pattern pattern, String text) {
        Matcher m = pattern.matcher(text);
        return m.find() ? fingerprint(m.group(1)) : null;
    }

    private static void learn(Map<String, BankDirectory> index, String key, BankDirectory bank) {
        if (key != null) index.merge(key, bank, (a, b) -> a == b ? a : BankDirectory.OTHER);
    }

    private Parsed parse(String hash, String address, String body) {
        String text = BankSms.normalize(body);
        // These common rejections never qualify, including on unknown senders.
        if (text.contains("لغو") || text.contains("تخفیف") || text.contains("http://") || text.contains("https://")) {
            return new Parsed(hash, null, null, null, null, null, null, false);
        }
        String from = BankSms.normalize(address);
        BankDirectory bank = BankDirectory.identify(from, text);
        BankSms row = BankSms.parseNormalized(bank, text);
        String account = field(ACCOUNT, text);
        String sender = (row != null || account != null) && NUMERIC.matcher(from).matches() ? fingerprint(from) : null;
        String ref = row == null ? null : field(REFERENCE, text);
        boolean timed = row != null && TIMED.matcher(text).find()
            && (text.contains("مانده") || text.contains("موجودی"));
        String order = row != null && text.contains("سفارش") ? field(ORDER, text) : null;
        return new Parsed(hash, sender, account, ref, order, bank, row, timed);
    }

    void add(String id, long date, String address, String body, boolean handled) {
        if (body == null || body.length() > 2000) return;
        if (address == null) address = "";
        String hash = fingerprint(address + '\0' + body);
        Parsed p = cache.recent.get(id);
        if (p == null || !hash.equals(p.fingerprint)) p = parse(hash, address, body);
        if (next.size() < CACHE_LIMIT) next.put(id, p);
        if (p.row != null && p.bank != null && p.bank != BankDirectory.OTHER) {
            // Include handled statements as evidence. Never learn from inferred banks.
            learn(senders, p.sender, p.bank);
            learn(accounts, p.account, p.bank);
        }
        if (p.row == null && (p.bank != null || p.sender == null || p.account == null)) return;
        entries.add(new Suggestion(id, date, p, handled, p.row == null ? body : null));
    }

    private void resolve(Suggestion s) {
        BankDirectory bank = senders.get(s.parsed.sender);
        if (bank != null && bank != BankDirectory.OTHER && bank == accounts.get(s.parsed.account)) {
            String text = BankSms.normalize(s.unresolved);
            s.row = BankSms.parseNormalized(bank, text);
            if (s.row != null) {
                s.reference = field(REFERENCE, text);
                s.order = field(ORDER, text);
            }
        }
        s.unresolved = null;
    }

    List<Suggestion> finish() {
        cache.recent = next;
        Map<String, Suggestion> receipts = new LinkedHashMap<>();
        for (Suggestion s : entries) {
            if (s.row == null) resolve(s);
            if (s.row == null) continue;
            // A repeated reference from the same source or an identical timed
            // statement with its balance is stronger evidence than the amount.
            String key = s.id;
            if (s.parsed.reference != null) {
                key = s.row.bank + ":" + s.row.kind + ":" + s.row.amount + ":" + s.row.last4 + ":"
                    + s.parsed.account + ":" + s.parsed.reference;
                if (s.row.bank.equals("other")) key += ":" + s.row.title + ":" + s.parsed.sender;
            } else if (s.parsed.timed) {
                key = s.parsed.fingerprint;
            }
            Suggestion first = receipts.putIfAbsent(key, s);
            if (first != null) {
                long maxGap = s.parsed.reference != null ? DAY : 300_000L;
                if (Math.abs(first.date - s.date) <= maxGap) first.absorb(s);
                else receipts.put(s.id, s);
            }
        }

        // Linear passes. Pair a final store receipt only with an unambiguous
        // bank credit. A coincidentally equal amount cannot establish a match.
        Map<Double, Suggestion> stores = new HashMap<>(), credits = new HashMap<>();
        Map<String, Suggestion> storeRefs = new HashMap<>(), bankRefs = new HashMap<>();
        for (Suggestion s : receipts.values()) {
            if (!s.row.kind.equals("income") || s.row.assumedRial || "pol".equals(s.row.detail)) continue;
            boolean store = s.row.bank.equals("other");
            if (store && !"refund".equals(s.row.detail)) continue;
            unique(store ? stores : credits, s.row.amount, s);
            if (s.parsed.reference != null) {
                unique(store ? storeRefs : bankRefs, s.row.amount + ":" + s.parsed.reference, s);
            }
        }
        for (Map.Entry<String, Suggestion> item : storeRefs.entrySet()) {
            match(item.getValue(), bankRefs.get(item.getKey()), true);
        }
        for (Suggestion store : stores.values()) {
            if (store != null) match(store, credits.get(store.row.amount), false);
        }
        List<Suggestion> pending = new ArrayList<>();
        for (Suggestion s : receipts.values()) if (!s.handled) pending.add(s);
        return pending;
    }

    static Suggestion find(List<Suggestion> pending, String id) {
        if (id == null) return null;
        for (Suggestion item : pending) {
            if (item.id.equals(id) || item.copies.contains(id)) return item;
        }
        return null;
    }

    private static void match(Suggestion store, Suggestion credit, boolean sameRef) {
        if (store == null || credit == null || Math.abs(credit.date - store.date) > DAY) return;
        boolean bothCards = !credit.row.last4.isEmpty() && !store.row.last4.isEmpty();
        if (bothCards && !credit.row.last4.equals(store.row.last4)) return;
        if (!sameRef) {
            if (store.parsed.reference != null && credit.parsed.reference != null) return;
            if (!"refund".equals(credit.row.detail) &&
                    (!bothCards || Math.abs(credit.date - store.date) > 300_000L)) return;
        }
        credit.row = credit.row.withRefund(store.row.title);
        credit.absorb(store);
    }

    private static <K> void unique(Map<K, Suggestion> index, K key, Suggestion s) {
        index.put(key, index.containsKey(key) ? null : s);
    }
}
