package com.inrp2p.app;

import android.content.Context;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.util.DisplayMetrics;

import java.util.List;

/**
 * The rate on the home screen, drawn: Bhai's little shop on its orange wall (DECISIONS D-47), the day's move on the sign
 * over his window, and beside it the board, what one USDT brings in lights with the last day's line under it. It is one
 * picture, because a launcher lends a widget no typeface but the phone's own; what it says is said again in words for
 * whoever hears the screen ({@link RateWidget}).
 *
 * Every measure is in dp. The room decides what is shown: two cells by two is the shop alone with the rate on its sign;
 * a low one goes without the line, then without the name; a tall one hangs the board over the shop from side to side.
 */
final class RateScene {
    /** What the widget has to say. */
    static final class Said {
        /** On the board, in lights: {@code ₹102.04}. */
        String number = "";
        /** Over the number and under the board: which way it is, and the other way. */
        String above = "";
        String below = "";
        /** Two more lines for a wall with room for them, each a few words and a figure: what a sum brings, the other way. */
        String[][] prices = {};
        /** On the shop's sign, and on the paper on its sill. */
        String sign = "";
        String paper = "";
        /** When it was read. */
        String at = "";
        List<Double> trail;
        /** The reading is an old one: its lights are low. */
        boolean old;
        /** It is being read again now. */
        boolean busy;
    }

    private static final int WALL = 0xFFF04E23;
    private static final int INK = 0xFF17120E;
    private static final int WHITE = 0xFFFFFFFF;
    private static final int FRAME = 0xFF1D1815;
    private static final int GLASS = 0xFF0A0706;
    private static final int AMBER = 0xFFFF9A70;

    /** The shop's picture: 780 by 821, of which 800 show; its sign's glass, its paper's front and its ledge. */
    private static final float SHOP_WIDE = 780;
    private static final float SHOP_HIGH = 800;
    private static final RectF SHOP_GLASS = new RectF(92, 30, 672, 101);
    private static final RectF SHOP_PAPER = new RectF(50, 722, 664, 800);
    private static final float SHOP_LEDGE = 702;
    /** Where the frame of his window begins, under the sign. */
    private static final int SHOP_ARCH = 128;
    /** The most of a phone's screen one picture takes, in pixels: Android refuses a widget whose pictures weigh too much. */
    private static final float MOST_OF_SCREEN = 0.3f;

    private final Resources resources;
    private final Bitmap shop;
    private final Drawable logo;
    private final Drawable again;
    private final Typeface bold;
    private final Typeface wide;

    RateScene(Context context) {
        resources = context.getResources();
        BitmapFactory.Options asDrawn = new BitmapFactory.Options();
        asDrawn.inScaled = false;
        shop = BitmapFactory.decodeResource(resources, R.drawable.shop, asDrawn);
        logo = context.getDrawable(R.drawable.logo);
        again = context.getDrawable(R.drawable.widget_refresh);
        bold = Build.VERSION.SDK_INT >= 26 ? resources.getFont(R.font.anek_bold) : Typeface.DEFAULT_BOLD;
        wide = Build.VERSION.SDK_INT >= 26 ? resources.getFont(R.font.anek_wide) : Typeface.DEFAULT_BOLD;
    }

    /** The scene at {@code w} by {@code h} dp, with corners of {@code round}. */
    Bitmap draw(float w, float h, float round, Said said) {
        DisplayMetrics screen = resources.getDisplayMetrics();
        float density = Math.min(screen.density, (float) Math.sqrt(MOST_OF_SCREEN * screen.widthPixels * screen.heightPixels / (w * h)));
        Bitmap picture = Bitmap.createBitmap(Math.max(1, Math.round(w * density)), Math.max(1, Math.round(h * density)), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(picture);
        canvas.scale(density, density);
        canvas.drawRect(0, 0, w, h, fill(WALL));

        if (w < 230 && w < 1.5f * h) {
            alone(canvas, w, h, said);
        } else {
            float shopHigh = Math.min(h, 0.47f * w * SHOP_HIGH / SHOP_WIDE);
            // A tall wall: the board hangs over the shop, and he has more of the wall.
            boolean tall = h - shopHigh >= 90;
            if (tall) shopHigh = Math.min(h - 112, 0.6f * w * SHOP_HIGH / SHOP_WIDE);
            float k = shopHigh / SHOP_HIGH;
            float shopLeft = w - SHOP_WIDE * k - (tall ? 1 : clear(round, k));
            float shopTop = h - shopHigh;
            float ledge = shopTop + SHOP_LEDGE * k;
            // The time stands on the ledge; on a low wall the ledge is thinner than its print, and lower still there is none.
            boolean timed = h >= 64;
            float floor = Math.min(ledge, h - (timed ? 21 : 3));
            shop(canvas, w, shopLeft, shopTop, k, 0);
            sign(canvas, shopLeft, shopTop, k, said.sign, said.old);
            paper(canvas, shopLeft, shopTop, k, said.paper);
            float right = shopLeft + 20 * k - 7;
            if (tall) over(canvas, w, right, shopTop, ledge, said);
            else beside(canvas, right, floor, said);
            if (timed) time(canvas, ledge, h, said);
        }
        corners(canvas, w, h, round);
        return picture;
    }

    /** How far a shop as high as the wall stands from its edge: enough for the sign to clear the widget's round corner. */
    private static float clear(float round, float k) {
        float under = Math.max(0, round - 16 * k);
        return Math.max(1, round - (float) Math.sqrt(round * round - under * under) - 90 * k + 1);
    }

    /** The shop from {@code from} of its picture down, and its ledge on to both edges: the picture's own edge, continued. */
    private void shop(Canvas canvas, float w, float left, float top, float k, int from) {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG | Paint.DITHER_FLAG);
        int wide = shop.getWidth();
        int high = shop.getHeight();
        float right = left + wide * k;
        float bottom = top + high * k;
        top += from * k;
        if (left > 0) canvas.drawBitmap(shop, new Rect(0, from, 1, high), new RectF(0, top, left + 1, bottom), paint);
        if (right < w) canvas.drawBitmap(shop, new Rect(wide - 1, from, wide, high), new RectF(right - 1, top, w, bottom), paint);
        canvas.drawBitmap(shop, new Rect(0, from, wide, high), new RectF(left, top, right, bottom), paint);
    }

    /** Two cells by two: the board from side to side, where the shop's sign would hang, and Bhai under it. */
    private void alone(Canvas canvas, float w, float h, Said said) {
        float dot = Math.min((w - 40) / Math.max(37, Led.cols(said.number)), 4.9f);
        float board = 17 + 7 * dot + (said.above.isEmpty() ? 0 : 15);
        // His window begins under the board; the picture's own sign is behind it.
        float k = Math.min((h - 13 - board) / (SHOP_HIGH - SHOP_ARCH), (w - 4) / SHOP_WIDE);
        float top = h - SHOP_HIGH * k;
        float left = (w - SHOP_WIDE * k) / 2;
        shop(canvas, w, left, top, k, SHOP_ARCH - 3);
        paper(canvas, left, top, k, said.old || said.at.isEmpty() ? said.at : said.paper);
        // A wall taller than all of it: the name in the room that is left.
        float over = top + SHOP_ARCH * k - 13 - board;
        boolean named = over >= 34;
        float name = Math.min(15, (w - 20) / 5.72f);
        if (named) logo(canvas, (w - 5.72f * name) / 2, 6 + (over - 34) / 3, name);
        float at = 7 + (named ? 32 + (over - 34) * 2 / 3 : over / 2);
        board(canvas, 8, at, w - 8, at + board, said, !said.above.isEmpty(), dot, 0, 1);
    }

    /** A board beside the shop, the name over it and the other price under it. */
    private void beside(Canvas canvas, float right, float floor, Said said) {
        float left = 9;
        float high = floor - 10;
        float dot = Math.min((right - left - 24) / Math.max(37, Led.cols(said.number)), 4.9f);
        // On a low wall the number is worth more than the words round it: first the other price goes, then the caption.
        boolean captioned = !said.above.isEmpty() && high >= 18 + 7 * 2.4f + 15;
        dot = Math.min(dot, (high - 18 - (captioned ? 15 : 0)) / 7);
        float board = 18 + 7 * dot + (captioned ? 15 : 0);
        boolean told = !said.below.isEmpty() && high - board >= 20;
        boolean lined = said.trail != null && said.trail.size() > 1;
        float under = told ? 25 : 5;
        float room = floor - 5 - under - board;
        // What there is room for: first the name, then the line, and the line taller while there is more.
        boolean named = room >= 34;
        if (named) room -= 34;
        float step = (right - left - 24) / 60;
        int rows = lined ? Math.min(9, (int) ((room - 7) / step)) : 0;
        if (rows >= 4) {
            board += 7 + rows * step;
            room -= 7 + rows * step;
        } else {
            rows = 0;
        }
        float top = 5 + (named ? 34 : 0) + Math.max(0, room) / 2;
        if (named) logo(canvas, 12, top - 31, 15);
        board(canvas, left, top, right, top + board, said, captioned, dot, rows, step);
        if (told) text(canvas, said.below, left + 4, top + board + 17, right - left - 6, 14.5f, bold, INK, Paint.Align.LEFT);
    }

    /** The board over the shop from side to side, and both prices printed on the wall beside it. */
    private void over(Canvas canvas, float w, float right, float shopTop, float ledge, Said said) {
        float left = 9;
        float side = w - 9;
        boolean captioned = !said.above.isEmpty();
        boolean lined = said.trail != null && said.trail.size() > 1;
        // The name goes over the board where there is room for it, and otherwise under it, over the prices.
        boolean named = shopTop >= 148;
        if (named) logo(canvas, 13, 9, 16);
        float top = named ? 42 : 9;
        float bottom = shopTop - 8;
        float inside = side - left - 24;
        float spare = bottom - top - 18 - (captioned ? 15 : 0);
        float dot = Math.min(inside / Math.max(37, Led.cols(said.number)), Math.min((spare - (lined ? 26 : 0)) / 7, 8.5f));
        float step = inside / 84;
        int rows = lined ? (int) Math.min(14, (spare - 7 * dot - 7) / step) : 0;
        board(canvas, left, top, side, top + 18 + (captioned ? 15 : 0) + 7 * dot + (rows > 0 ? 7 + rows * step : 0), said, captioned, dot, rows, step);

        float room = right - left - 8;
        float at = shopTop;
        if (!named) {
            logo(canvas, 13, at, 16);
            at += 30;
        }
        // The rest in the middle of the wall that is left: the prices one under the other, or why there are none.
        at += Math.max(2, (ledge - at - 46 * Math.max(1, said.prices.length) + 2) / 2);
        if (said.prices.length == 0) text(canvas, said.below, left + 5, at + 26, room, 15, bold, INK, Paint.Align.LEFT);
        for (String[] price : said.prices) {
            price(canvas, price[0], price[1], left + 5, at, room);
            at += 46;
        }
    }

    private void price(Canvas canvas, String which, String number, float left, float top, float room) {
        text(canvas, which, left, top + 13, room, 14, bold, INK, Paint.Align.LEFT);
        text(canvas, number, left - 1, top + 37, room, 25, wide, WHITE, Paint.Align.LEFT);
    }

    private void board(Canvas canvas, float left, float top, float right, float bottom, Said said, boolean captioned, float dot, int rows, float step) {
        // The board stands off the wall: its shadow under it, the light along its lower edge.
        for (int i = 0; i < 4; i++) rounded(canvas, left + 3 - i, top + 6, right - 3 + i, bottom + 2 + i * 1.6f, 13, 0x123C1200);
        rounded(canvas, left, top + 1, right, bottom + 1, 13, 0x3DFFFFFF);
        rounded(canvas, left, top, right, bottom, 13, FRAME);
        rounded(canvas, left + 4, top + 4, right - 4, bottom - 4, 9.5f, GLASS);
        float x = left + 12;
        float y = top + 9;
        float strength = said.old ? 0.5f : 1;
        if (captioned) {
            text(canvas, said.above, x, y + 9.5f, right - x - 10, 12.5f, bold, AMBER, Paint.Align.LEFT);
            y += 15;
        }
        Led.words(canvas, said.number, x, y, dot, false, strength);
        if (rows > 0) Led.line(canvas, said.trail, x, y + 7 * dot + 7, Math.round((right - left - 24) / step), rows, step, strength);
    }

    /** What the shop's own sign says. */
    private void sign(Canvas canvas, float left, float top, float k, String words, boolean old) {
        if (words.isEmpty()) return;
        float glass = SHOP_GLASS.width() * k;
        float dot = Math.min(glass / (Led.cols(words) + 2), SHOP_GLASS.height() * k / 8.6f);
        float x = left + SHOP_GLASS.centerX() * k - Led.cols(words) * dot / 2;
        float y = top + SHOP_GLASS.centerY() * k - 3.5f * dot;
        Led.words(canvas, words, x, y, dot, true, old ? 0.5f : 1);
    }

    private void paper(Canvas canvas, float left, float top, float k, String words) {
        text(canvas, words, left + SHOP_PAPER.centerX() * k, top + (SHOP_PAPER.centerY() + 22) * k, SHOP_PAPER.width() * k - 8, 66 * k, bold, INK, Paint.Align.CENTER);
    }

    /** On the ledge: when the rate was read, and the arrow that reads it again. */
    private void time(Canvas canvas, float ledge, float h, Said said) {
        float middle = Math.min((ledge + h) / 2 + 1, h - 9);
        float end = text(canvas, said.at, 14, middle + 4.6f, 130, 13.5f, bold, WHITE, Paint.Align.LEFT);
        canvas.save();
        canvas.translate(14 + end + (end > 0 ? 7 : 0), middle - 8);
        canvas.scale(16f / 24, 16f / 24);
        again.setBounds(0, 0, 24, 24);
        again.setAlpha(said.busy ? 90 : 255);
        again.draw(canvas);
        canvas.restore();
    }

    private void logo(Canvas canvas, float left, float top, float size) {
        canvas.save();
        canvas.translate(left, top);
        canvas.scale(size / 100, size / 100);
        logo.setBounds(0, 0, 572, 170);
        logo.draw(canvas);
        canvas.restore();
    }

    /** One line of print, set smaller where the room is short. How wide it came out. */
    private static float text(Canvas canvas, String words, float x, float baseline, float room, float size, Typeface face, int color, Paint.Align align) {
        if (words.isEmpty()) return 0;
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        paint.setTypeface(face);
        paint.setTextSize(size);
        paint.setColor(color);
        paint.setTextAlign(align);
        float wide = paint.measureText(words);
        if (wide > room) {
            paint.setTextSize(size * room / wide);
            wide = room;
        }
        canvas.drawText(words, x, baseline, paint);
        return wide;
    }

    private static void rounded(Canvas canvas, float left, float top, float right, float bottom, float round, int color) {
        canvas.drawRoundRect(new RectF(left, top, right, bottom), round, round, fill(color));
    }

    private static Paint fill(int color) {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(color);
        return paint;
    }

    /** The corners the launcher gives its widgets, for the launchers that leave them to the widget. */
    private static void corners(Canvas canvas, float w, float h, float round) {
        Path outside = new Path();
        outside.setFillType(Path.FillType.EVEN_ODD);
        outside.addRect(-1, -1, w + 1, h + 1, Path.Direction.CW);
        outside.addRoundRect(new RectF(0, 0, w, h), round, round, Path.Direction.CW);
        Paint cut = new Paint(Paint.ANTI_ALIAS_FLAG);
        cut.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.CLEAR));
        canvas.drawPath(outside, cut);
    }
}
