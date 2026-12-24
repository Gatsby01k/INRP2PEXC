package com.inrp2p.app;

import android.annotation.TargetApi;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The USDT rate on the home screen (ADR 0035 §2.6): Bhai's little shop, with what one USDT brings on its board — the
 * number over the window on the home page and in the app —, how it moved over the last day, its line, and what a USDT
 * costs. {@link RateScene} draws it. It is the public market rate (the home page's own, `inrp2p.com/api/market-rate`,
 * cached at the edge), not a price: a tap opens the Exchange, where Bhai gives a firm one.
 *
 * Read again every half hour (Android's shortest period for a widget), on a tap of its arrow, and whenever the app is
 * opened; the last good reading is kept, so a phone with no signal still shows it, with the time it was read.
 */
public class RateWidget extends AppWidgetProvider {
    private static final String PREFS = "rate_widget";
    private static final String PATH = "/api/market-rate";
    /** A rate read this recently is shown as it is: a tap of the arrow, or the app opened again, asks no one. */
    private static final long FRESH_MS = 30 * 1000L;
    /** Older than this and the reading says it is offline, with its time. */
    private static final long STALE_MS = 45 * 60 * 1000L;
    /** The sum whose rupees a tall widget prints. */
    private static final BigDecimal SUM = BigDecimal.valueOf(1000);
    private static final ExecutorService READER = Executors.newSingleThreadExecutor();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context, manager, ids, goAsync(), false);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        // Resized: drawn again at its new size from the last reading; nothing is fetched.
        show(context, manager, new int[] {id}, Reading.load(context), false);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_REFRESH.equals(intent.getAction())) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, RateWidget.class));
            if (ids.length > 0) refresh(context, manager, ids, goAsync(), true);
            return;
        }
        super.onReceive(context, intent);
    }

    private static final String ACTION_REFRESH = "com.inrp2p.app.action.REFRESH_RATE";

    /** The app was opened: the rate on the home screen, if there is one, is read again in the background. */
    static void refreshSoon(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, RateWidget.class));
        if (ids.length == 0) return;
        context.sendBroadcast(new Intent(context, RateWidget.class).setAction(ACTION_REFRESH));
    }

    private static void refresh(Context context, AppWidgetManager manager, int[] ids, PendingResult done, boolean asked) {
        Context app = context.getApplicationContext();
        Reading kept = Reading.load(app);
        if (kept != null && System.currentTimeMillis() - kept.at < FRESH_MS) {
            show(app, manager, ids, kept, false);
            done.finish();
            return;
        }
        // Show the arrow working while the rate is read.
        if (asked) show(app, manager, ids, kept, true);
        READER.execute(() -> {
            Reading read = null;
            try {
                read = Reading.fetch(app);
                read.save(app);
            } catch (IOException | JSONException | RuntimeException ignored) {
                // No signal, or the site away: the last reading stays, marked with its time.
            }
            show(app, manager, ids, read != null ? read : kept, false);
            done.finish();
        });
    }

    private static void show(Context context, AppWidgetManager manager, int[] ids, Reading r, boolean busy) {
        RateScene scene = new RateScene(context);
        RateScene.Said said = said(context, r, busy);
        String heard = heard(context, r, said);
        for (int id : ids) manager.updateAppWidget(id, views(context, scene, said, heard, manager.getAppWidgetOptions(id)));
    }

    /** The scene at each size this launcher shows the widget at, the phone held upright and on its side. */
    private static RemoteViews views(Context context, RateScene scene, RateScene.Said said, String heard, Bundle size) {
        if (Build.VERSION.SDK_INT >= 31) {
            ArrayList<SizeF> sizes = Build.VERSION.SDK_INT >= 33
                ? size.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF.class)
                : legacySizes(size);
            Map<SizeF, RemoteViews> each = new HashMap<>();
            if (sizes != null) {
                for (SizeF s : sizes) {
                    if (each.size() < 4 && s.getWidth() > 0 && s.getHeight() > 0) each.put(s, picture(context, scene.draw(s.getWidth(), s.getHeight(), round(context), said), heard));
                }
            }
            if (!each.isEmpty()) return new RemoteViews(each);
        }
        int narrow = positive(size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), 340);
        int tall = positive(size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT), 170);
        int broad = positive(size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), narrow);
        int low = positive(size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT), tall);
        RemoteViews upright = picture(context, scene.draw(narrow, tall, round(context), said), heard);
        if (broad == narrow && low == tall) return upright;
        return new RemoteViews(picture(context, scene.draw(broad, low, round(context), said), heard), upright);
    }

    @TargetApi(31)
    @SuppressWarnings("deprecation")
    private static ArrayList<SizeF> legacySizes(Bundle size) {
        return size.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
    }

    /** The drawn scene in the launcher's hands: a tap opens the Exchange, a tap where the arrow is reads the rate again. */
    private static RemoteViews picture(Context context, Bitmap scene, String heard) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_rate);
        views.setImageViewBitmap(R.id.widget_scene, scene);
        views.setContentDescription(R.id.widget_scene, heard);
        views.setViewVisibility(R.id.widget_refresh, View.VISIBLE);
        Intent exchange = new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + context.getString(R.string.hostName) + "/exchange"), context, LauncherActivity.class);
        views.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(context, 1, exchange, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        Intent again = new Intent(context, RateWidget.class).setAction(ACTION_REFRESH);
        views.setOnClickPendingIntent(R.id.widget_refresh, PendingIntent.getBroadcast(context, 2, again, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return views;
    }

    /** What the reading comes to, in the few words and figures the scene has room for. */
    static RateScene.Said said(Context context, Reading r, boolean busy) {
        RateScene.Said said = new RateScene.Said();
        said.busy = busy;
        said.paper = context.getString(R.string.widgetPaper);
        said.sign = "INRP2P";
        if (r == null) {
            said.number = "₹---.--";
            said.below = context.getString(R.string.widgetWaiting);
            return said;
        }
        said.old = System.currentTimeMillis() - r.at > STALE_MS;
        said.at = said.old ? context.getString(R.string.widgetStale, time(context, r)) : time(context, r);
        // What a USDT brings; where only the other way has a rate, what it costs.
        BigDecimal rate = r.sell != null ? new BigDecimal(r.sell) : r.buy != null ? new BigDecimal(r.buy) : null;
        if (rate == null) {
            said.number = context.getString(R.string.widgetPausedSign);
            said.below = context.getString(R.string.widgetPaused);
            return said;
        }
        boolean sells = r.sell != null;
        said.number = paise(rate);
        said.above = context.getString(sells ? R.string.widgetSellAt : R.string.widgetBuyAt);
        String[] sum = {context.getString(sells ? R.string.widgetSumBrings : R.string.widgetSumCosts), whole(rate.multiply(SUM))};
        if (sells && r.buy != null) {
            String other = paise(new BigDecimal(r.buy));
            said.below = context.getString(R.string.widgetBuy, other);
            said.prices = new String[][] {sum, {context.getString(R.string.widgetBuyAt), other}};
        } else {
            said.prices = new String[][] {sum};
        }
        said.trail = r.trail;
        Double change = r.change();
        if (change != null) said.sign = String.format(Locale.ROOT, "%s%.2f%%", change >= 0 ? "▲" : "▼", Math.abs(change));
        return said;
    }

    /** When it was read, on the phone's own clock. */
    private static String time(Context context, Reading r) {
        return DateFormat.getTimeFormat(context).format(new Date(r.at));
    }

    /** The same in words, for whoever hears the screen. */
    private static String heard(Context context, Reading r, RateScene.Said said) {
        if (said.above.isEmpty()) return context.getString(R.string.widgetLabel) + ". " + said.below;
        StringBuilder words = new StringBuilder("1 USDT. ").append(said.above).append(' ').append(said.number).append('.');
        if (!said.below.isEmpty()) words.append(' ').append(said.below).append('.');
        Double change = r.change();
        if (change != null) words.append(' ').append(context.getString(change >= 0 ? R.string.widgetUp : R.string.widgetDown, String.format(Locale.ROOT, "%.2f%%", Math.abs(change))));
        return words.append(' ').append(context.getString(R.string.widgetReadAt, time(context, r))).toString();
    }

    /** The corners Android 12 gives every widget; before it, the site's own. */
    private static float round(Context context) {
        if (Build.VERSION.SDK_INT < 31) return 24;
        return context.getResources().getDimension(android.R.dimen.system_app_widget_background_radius) / context.getResources().getDisplayMetrics().density;
    }

    /** A rate as the home page's sign writes it: rupees to the paisa, what is past it left off. */
    static String paise(BigDecimal value) {
        return "₹" + value.setScale(2, RoundingMode.DOWN).toPlainString();
    }

    /** Whole rupees, in lakhs. */
    static String whole(BigDecimal value) {
        return "₹" + NumberFormat.getIntegerInstance(new Locale("en", "IN")).format(value.setScale(0, RoundingMode.HALF_UP));
    }

    private static int positive(int value, int fallback) {
        return value > 0 ? value : fallback;
    }

    /** One reading of the market rate, as the site gives it, and when it was read. */
    static final class Reading {
        final String sell;
        final String buy;
        final List<Double> trail;
        final long at;

        Reading(String sell, String buy, List<Double> trail, long at) {
            this.sell = sell;
            this.buy = buy;
            this.trail = trail;
            this.at = at;
        }

        /** The day's move in per cent, first point of the line to the last. */
        Double change() {
            if (trail.size() < 2 || trail.get(0) == 0) return null;
            return (trail.get(trail.size() - 1) - trail.get(0)) / trail.get(0) * 100;
        }

        static Reading fetch(Context context) throws IOException, JSONException {
            URL url = new URL("https://" + context.getString(R.string.publicHost) + PATH);
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(6000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "INRP2P-Android/" + context.getString(R.string.appVersion));
            try {
                int code = connection.getResponseCode();
                if (code != 200 && code != 503) throw new IOException("market rate " + code);
                InputStream in = code == 200 ? connection.getInputStream() : connection.getErrorStream();
                if (in == null) throw new IOException("market rate: no body");
                JSONObject body = new JSONObject(readAtMost(in, 64 * 1024));
                List<Double> trail = new ArrayList<>();
                JSONArray points = body.optJSONArray("trail");
                if (points != null) {
                    for (int i = 0; i < points.length() && i < 200; i++) {
                        double v = Double.parseDouble(points.getString(i));
                        if (Double.isFinite(v) && v > 0) trail.add(v);
                    }
                }
                return new Reading(rate(body, "SELL_USDT"), rate(body, "BUY_USDT"), trail, System.currentTimeMillis());
            } finally {
                connection.disconnect();
            }
        }

        void save(Context context) {
            StringBuilder line = new StringBuilder();
            for (double v : trail) {
                if (line.length() > 0) line.append(',');
                line.append(v);
            }
            prefs(context).edit().putString("sell", sell).putString("buy", buy).putString("trail", line.toString()).putLong("at", at).apply();
        }

        static Reading load(Context context) {
            SharedPreferences p = prefs(context);
            long at = p.getLong("at", 0L);
            if (at == 0L) return null;
            List<Double> trail = new ArrayList<>();
            String line = p.getString("trail", "");
            if (line != null && !line.isEmpty()) {
                for (String part : line.split(",")) {
                    try {
                        trail.add(Double.parseDouble(part));
                    } catch (NumberFormatException ignored) {
                        // A point that does not read is left out of the line.
                    }
                }
            }
            return new Reading(p.getString("sell", null), p.getString("buy", null), trail, at);
        }

        /** A rate the site gave: a positive decimal string, or none. */
        private static String rate(JSONObject body, String key) {
            if (body.isNull(key)) return null;
            String value = body.optString(key, "");
            return value.matches("^\\d{1,6}(\\.\\d{1,6})?$") && new BigDecimal(value).signum() > 0 ? value : null;
        }

        private static String readAtMost(InputStream in, int limit) throws IOException {
            try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int total = 0;
                int n;
                while ((n = stream.read(buffer)) != -1) {
                    total += n;
                    if (total > limit) throw new IOException("market rate: too long");
                    out.write(buffer, 0, n);
                }
                return out.toString(StandardCharsets.UTF_8.name());
            }
        }

        private static SharedPreferences prefs(Context context) {
            return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        }
    }
}
