package com.inrp2p.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;
import android.net.Uri;
import android.os.Bundle;
import android.text.format.DateFormat;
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
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The USDT rate on the home screen (ADR 0035 §2.6): the market's rate now — the two directions' mid, as the
 * workspace's bar shows it —, how it moved over the last day, its line, and what buying and selling stand at. It is
 * the public market rate (the home page's own, `inrp2p.com/api/market-rate`, cached at the edge), not a price: a tap
 * opens the Exchange, where the desk gives a firm one.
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
    private static final int UP = 0xFF157A45;
    private static final int DOWN = 0xFFB3224B;
    private static final ExecutorService READER = Executors.newSingleThreadExecutor();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context, manager, ids, goAsync(), false);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        // Resized: drawn again at its new size from the last reading; nothing is fetched.
        draw(context, manager, id, Reading.load(context), false);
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
            for (int id : ids) draw(app, manager, id, kept, false);
            done.finish();
            return;
        }
        // Show the arrow working while the rate is read.
        if (asked) {
            for (int id : ids) draw(app, manager, id, kept, true);
        }
        READER.execute(() -> {
            Reading read = null;
            try {
                read = Reading.fetch(app);
                read.save(app);
            } catch (IOException | JSONException | RuntimeException ignored) {
                // No signal, or the site away: the last reading stays, marked with its time.
            }
            Reading shown = read != null ? read : kept;
            for (int id : ids) draw(app, manager, id, shown, false);
            done.finish();
        });
    }

    private static void draw(Context context, AppWidgetManager manager, int id, Reading r, boolean busy) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_rate);

        Intent exchange = new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + context.getString(R.string.hostName) + "/exchange"), context, LauncherActivity.class);
        views.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(context, 1, exchange, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        Intent again = new Intent(context, RateWidget.class).setAction(ACTION_REFRESH);
        views.setOnClickPendingIntent(R.id.widget_refresh, PendingIntent.getBroadcast(context, 2, again, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        views.setInt(R.id.widget_refresh, "setImageAlpha", busy ? 90 : 255);

        Bundle size = manager.getAppWidgetOptions(id);
        int widthDp = positive(size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), 250);
        int heightDp = positive(size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT), 170);

        BigDecimal mid = r == null ? null : r.mid();
        if (mid == null) {
            views.setTextViewText(R.id.widget_mid, "—");
            views.setViewVisibility(R.id.widget_change, View.GONE);
            views.setViewVisibility(R.id.widget_line, View.INVISIBLE);
            views.setTextViewText(R.id.widget_buy, r == null ? context.getString(R.string.widgetWaiting) : context.getString(R.string.widgetPaused));
            views.setTextViewText(R.id.widget_sell, "");
            views.setTextViewText(R.id.widget_at, context.getString(R.string.widgetMarket));
            manager.updateAppWidget(id, views);
            return;
        }

        views.setTextViewText(R.id.widget_mid, rupees(mid));
        views.setTextViewText(R.id.widget_buy, r.buy == null ? "" : context.getString(R.string.widgetBuy, rupees(new BigDecimal(r.buy))));
        views.setTextViewText(R.id.widget_sell, r.sell == null ? "" : context.getString(R.string.widgetSell, rupees(new BigDecimal(r.sell))));
        String time = DateFormat.getTimeFormat(context).format(new Date(r.at));
        boolean stale = System.currentTimeMillis() - r.at > STALE_MS;
        views.setTextViewText(R.id.widget_at, stale ? context.getString(R.string.widgetStale, time) : context.getString(R.string.widgetAt, time));

        Double change = r.change();
        if (change == null) {
            views.setViewVisibility(R.id.widget_change, View.GONE);
        } else {
            boolean rose = change >= 0;
            views.setViewVisibility(R.id.widget_change, View.VISIBLE);
            views.setTextViewText(R.id.widget_change, String.format(Locale.ROOT, "%s %.2f%%", rose ? "▲" : "▼", Math.abs(change)));
            views.setTextColor(R.id.widget_change, rose ? UP : DOWN);
            views.setInt(R.id.widget_change, "setBackgroundResource", rose ? R.drawable.widget_chip_up : R.drawable.widget_chip_down);
        }

        // The line has the room left after the pair, the rate and the two directions; on a short widget, none.
        float density = context.getResources().getDisplayMetrics().density;
        int lineWidthDp = widthDp - 32;
        int lineHeightDp = heightDp - 118;
        if (r.trail.size() >= 2 && lineWidthDp > 60 && lineHeightDp >= 24) {
            boolean rose = change == null || change >= 0;
            views.setViewVisibility(R.id.widget_line, View.VISIBLE);
            views.setImageViewBitmap(R.id.widget_line, line(r.trail, Math.round(lineWidthDp * density), Math.round(lineHeightDp * density), density, rose ? UP : DOWN));
        } else {
            views.setViewVisibility(R.id.widget_line, lineHeightDp >= 24 ? View.INVISIBLE : View.GONE);
        }
        manager.updateAppWidget(id, views);
    }

    /** The last day's line, as the workspace's bar draws it: green when the day rose, red when it fell, a dot at now. */
    static Bitmap line(List<Double> values, int width, int height, float density, int color) {
        Bitmap bitmap = Bitmap.createBitmap(Math.max(width, 2), Math.max(height, 2), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        double lo = Double.MAX_VALUE;
        double hi = -Double.MAX_VALUE;
        for (double v : values) {
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
        }
        double span = hi - lo == 0 ? 1 : hi - lo;
        float pad = 4 * density;
        float w = width - 2 * pad;
        float h = height - 2 * pad;
        Path stroke = new Path();
        float lastX = pad;
        float lastY = pad + h / 2;
        for (int i = 0; i < values.size(); i++) {
            float x = pad + w * i / (values.size() - 1);
            float y = pad + (float) (h - (values.get(i) - lo) / span * h);
            if (i == 0) stroke.moveTo(x, y);
            else stroke.lineTo(x, y);
            lastX = x;
            lastY = y;
        }
        Path fill = new Path(stroke);
        fill.lineTo(lastX, height);
        fill.lineTo(pad, height);
        fill.close();

        Paint under = new Paint(Paint.ANTI_ALIAS_FLAG);
        under.setStyle(Paint.Style.FILL);
        under.setShader(new LinearGradient(0, pad, 0, height, (color & 0x00FFFFFF) | 0x33000000, color & 0x00FFFFFF, Shader.TileMode.CLAMP));
        canvas.drawPath(fill, under);

        Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
        pen.setStyle(Paint.Style.STROKE);
        pen.setStrokeWidth(2 * density);
        pen.setStrokeCap(Paint.Cap.ROUND);
        pen.setStrokeJoin(Paint.Join.ROUND);
        pen.setColor(color);
        canvas.drawPath(stroke, pen);

        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(color);
        canvas.drawCircle(lastX, lastY, 3.5f * density, dot);
        return bitmap;
    }

    /** A rate as the workspace writes it (`formatRate`): rupees, at least two decimals, no trailing zeros past them. */
    static String rupees(BigDecimal value) {
        BigDecimal v = value.setScale(6, RoundingMode.HALF_EVEN).stripTrailingZeros();
        if (v.scale() < 2) v = v.setScale(2, RoundingMode.UNNECESSARY);
        return "₹" + v.toPlainString();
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

        BigDecimal mid() {
            BigDecimal s = decimal(sell);
            BigDecimal b = decimal(buy);
            if (s != null && b != null) return s.add(b).divide(BigDecimal.valueOf(2), 6, RoundingMode.HALF_EVEN);
            return s != null ? s : b;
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

        private static BigDecimal decimal(String value) {
            return value == null ? null : new BigDecimal(value);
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
