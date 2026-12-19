package com.inrp2p.app;

import android.content.Context;
import android.content.SharedPreferences;

import java.security.SecureRandom;
import java.util.regex.Pattern;

/**
 * ADR 0036: one deal's watch for the bank's SMS — which deal, how much, where to go back to, and until when. It is kept
 * on the phone (in the app's private storage, never backed up), not only in the watcher on screen: a cheap phone closes
 * a background app while its owner is in their bank's app, and the SMS still has to reach them when it comes.
 *
 * {@link #token} is new for every watch and known only to this app: the watcher accepts an SMS handed to it from the
 * app's own notification only when the notification carries it, so no other app can hand the watcher an intent of its
 * choosing to open.
 *
 * {@link #nonce} is the deal page's own, given with the request and handed back with the SMS: the page reads a message
 * only with the nonce it gave, so a link with a message someone else typed shows nothing there as the bank's.
 */
final class SmsWatch {
    /** Half an hour: the longest a buyer has to pay, with room to spare. */
    static final long LENGTH_MS = 30 * 60 * 1000L;

    private static final String PREFS = "sms_watch";
    private static final Pattern REF = Pattern.compile("^[A-Za-z0-9-]{3,48}$");
    private static final Pattern AMOUNT = Pattern.compile("^\\d{1,13}(\\.\\d{1,2})?$");
    /** The deal pages the watcher can return to: the one deal it watches for, and nothing else on the host. */
    private static final String[] DEAL_PAGES = {"/trades/", "/traders/orders/", "/deals/"};
    private static final Pattern NONCE = Pattern.compile("^[0-9a-f]{32}$");

    final String ref;
    final String amount;
    final String back;
    final String token;
    /** The page's nonce for this watch; null from a page that gave none. */
    final String nonce;
    final long until;

    private SmsWatch(String ref, String amount, String back, String token, String nonce, long until) {
        this.ref = ref;
        this.amount = amount;
        this.back = back;
        this.token = token;
        this.nonce = nonce;
        this.until = until;
    }

    /** A page's nonce as it may be handed back: thirty-two lowercase hex digits, or nothing. */
    static String nonceOf(String raw) {
        return raw != null && NONCE.matcher(raw).matches() ? raw : null;
    }

    /**
     * Whether a deal page asked for something this app will do: a reference, an amount in rupees to the paisa, and the
     * page of that same deal to go back to. The SMS goes back in that page's address, so the page may only be the deal's
     * own — never another page of the host, which could pass an address fragment on to somewhere else.
     */
    static boolean valid(String ref, String amount, String back) {
        if (ref == null || amount == null || back == null) return false;
        if (!REF.matcher(ref).matches() || !AMOUNT.matcher(amount).matches()) return false;
        for (String page : DEAL_PAGES) {
            if (back.equals(page + ref)) return true;
        }
        return false;
    }

    /** A new watch for this deal, from now: any earlier one is replaced. */
    static SmsWatch start(Context context, String ref, String amount, String back, String nonce) {
        byte[] bytes = new byte[16];
        new SecureRandom().nextBytes(bytes);
        StringBuilder token = new StringBuilder(32);
        for (byte b : bytes) token.append(String.format("%02x", b));
        SmsWatch watch = new SmsWatch(ref, amount, back, token.toString(), nonceOf(nonce), System.currentTimeMillis() + LENGTH_MS);
        prefs(context).edit()
            .putString("ref", watch.ref)
            .putString("amount", watch.amount)
            .putString("back", watch.back)
            .putString("token", watch.token)
            .putString("nonce", watch.nonce)
            .putLong("until", watch.until)
            .apply();
        return watch;
    }

    /** The watch on this phone, if there is one and it still holds together; null otherwise. */
    static SmsWatch load(Context context) {
        SharedPreferences p = prefs(context);
        String ref = p.getString("ref", null);
        String amount = p.getString("amount", null);
        String back = p.getString("back", null);
        String token = p.getString("token", null);
        long until = p.getLong("until", 0L);
        if (token == null || token.length() != 32 || !valid(ref, amount, back)) return null;
        return new SmsWatch(ref, amount, back, token, nonceOf(p.getString("nonce", null)), until);
    }

    static void clear(Context context) {
        prefs(context).edit().clear().apply();
    }

    boolean live() {
        long left = until - System.currentTimeMillis();
        // A clock moved far back would otherwise keep a watch alive for longer than it was ever meant to be.
        return left > 0 && left <= LENGTH_MS;
    }

    boolean sameDeal(String otherRef) {
        return ref.equals(otherRef);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
