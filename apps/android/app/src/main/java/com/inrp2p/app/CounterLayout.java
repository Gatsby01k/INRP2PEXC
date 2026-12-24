package com.inrp2p.app;

import android.content.Context;
import android.content.res.TypedArray;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.util.AttributeSet;
import android.view.View;
import android.view.ViewGroup;

/**
 * Bhai's window and the paper slip over its ledge (DECISIONS D-47), as the site's pages on a phone draw them. The one
 * child is what the slip says: the paper is as wide as the sheet in the picture and as long as the words need.
 *
 * Two windows. {@code sign} is the home page's: the whole window under its sign, whose words are lit in dots, and a sheet
 * narrower than the wall. {@code visor} is a deal's: Bhai close to, his visor saying what is left of the time, and the
 * sheet from edge to edge.
 *
 * Where the room is short the window gives way, never the words: the whole window becomes Bhai close to, under the bar
 * as a deal has him, and what of him there is still no room for goes up behind it.
 */
public final class CounterLayout extends ViewGroup {
    /** The site's phone design is 390 wide, and so are its pictures; past this many dp a window grows no more. */
    private static final float DESIGN = 390;
    private static final float WIDEST = 460;
    /** Under the sheet: its torn edge and the shadow it throws, in dp. */
    private static final float FOOT = 20;
    private static final float TOOTH = 9;
    /** The ledge's height, and the colour everything's shadow has on this wall. */
    private static final float LEDGE = 56.3f;
    private static final int SHADE = 0x008C2200;

    /** One of the two windows: its picture, what of it shows, its ledge, its glass and its sheet, in the design's pixels. */
    private enum Scene {
        SIGN(R.drawable.counter, 24, 410, 353.7f, new RectF(38, 39.3f, 351.5f, 72.3f), 11, 334.3f),
        VISOR(R.drawable.window_off, 0, 200, 173.7f, new RectF(138.2f, 69.5f, 251.6f, 139.2f), 16, 390);

        final int picture;
        final float top;
        final float bottom;
        final float ledge;
        final RectF glass;
        final int rows;
        final float sheet;

        Scene(int picture, float top, float bottom, float ledge, RectF glass, int rows, float sheet) {
            this.picture = picture;
            this.top = top;
            this.bottom = bottom;
            this.ledge = ledge;
            this.glass = glass;
            this.rows = rows;
            this.sheet = sheet;
        }
    }

    /** The window asked for, and the one there is room for. */
    private final Scene asked;
    private Scene scene;
    private final Bitmap[] pictures = new Bitmap[Scene.values().length];
    private final float dp;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG | Paint.DITHER_FLAG);
    private final Paint paper = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint shade = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path foot = new Path();
    private final Rect from = new Rect();
    private final RectF to = new RectF();
    /** What is lit: on the sign, and on the visor where that is all there is room for. */
    private String words = "";
    private String near = "";
    /** One pixel of the design, on this screen. */
    private float unit = 1;
    /** As much of the window's top as is behind the wall. */
    private int hidden;

    public CounterLayout(Context context, AttributeSet attrs) {
        super(context, attrs);
        TypedArray given = context.obtainStyledAttributes(attrs, R.styleable.CounterLayout);
        asked = given.getInt(R.styleable.CounterLayout_scene, 0) == 1 ? Scene.VISOR : Scene.SIGN;
        scene = asked;
        String said = given.getString(R.styleable.CounterLayout_lights);
        if (said != null) words = said;
        said = given.getString(R.styleable.CounterLayout_lightsNear);
        near = said != null ? said : words;
        given.recycle();
        dp = getResources().getDisplayMetrics().density;
        paper.setColor(context.getColor(R.color.paper));
        setWillNotDraw(false);
    }

    /** What the sign or the visor says, in dots. It is decoration: the slip says it too. */
    void setLights(String said) {
        if (words.equals(said)) return;
        words = said;
        near = said;
        invalidate();
    }

    @Override
    protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        int room = MeasureSpec.getMode(heightSpec) == MeasureSpec.UNSPECIFIED ? Integer.MAX_VALUE : MeasureSpec.getSize(heightSpec);
        unit = Math.min(width, WIDEST * dp) / DESIGN;
        int height = measured(asked);
        if (height > room && asked != Scene.VISOR) height = measured(Scene.VISOR);
        hidden = Math.min(Math.max(0, height - room), window());
        // Bhai close to stands right under the bar, whatever is left below his slip.
        setMeasuredDimension(width, scene == asked ? Math.min(height - hidden, room) : room);
    }

    /** How tall the window and its slip come out, with this one of the two. */
    private int measured(Scene which) {
        scene = which;
        View slip = getChildAt(0);
        slip.measure(MeasureSpec.makeMeasureSpec(Math.round(scene.sheet * unit), MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED));
        return window() + slip.getMeasuredHeight() + Math.round(FOOT * dp);
    }

    /** The window's own height, down to where its sheet goes on. */
    private int window() {
        return Math.round((scene.bottom - scene.top) * unit);
    }

    private Bitmap picture() {
        int at = scene.ordinal();
        if (pictures[at] == null) {
            BitmapFactory.Options asDrawn = new BitmapFactory.Options();
            asDrawn.inScaled = false;
            pictures[at] = BitmapFactory.decodeResource(getResources(), scene.picture, asDrawn);
        }
        return pictures[at];
    }

    @Override
    protected void onLayout(boolean changed, int l, int t, int r, int b) {
        View slip = getChildAt(0);
        int left = (r - l - slip.getMeasuredWidth()) / 2;
        int top = window() - hidden;
        slip.layout(left, top, left + slip.getMeasuredWidth(), top + slip.getMeasuredHeight());
    }

    @Override
    protected void onDraw(Canvas canvas) {
        int width = getWidth();
        float left = (width - DESIGN * unit) / 2;
        float top = -scene.top * unit - hidden;
        if (left > 0) ledge(canvas, width, top);
        Bitmap picture = picture();
        from.set(0, 0, picture.getWidth(), picture.getHeight());
        to.set(left, top, left + DESIGN * unit, top + scene.bottom * unit);
        canvas.drawBitmap(picture, from, to, paint);
        lights(canvas, scene == asked ? words : near, left, top);
        sheet(canvas, width, top + scene.bottom * unit);
        // The bar over the screen stands in front of him: its shadow falls on the window.
        if (scene != asked) shadow(canvas, 0, 0, width, 7, 0x59);
    }

    /** The picture's ledge, on to both sides of a wall wider than it: its lit top, its edge, its front. */
    private void ledge(Canvas canvas, int width, float window) {
        float top = window + scene.ledge * unit;
        float high = LEDGE * unit;
        shade.setShader(new LinearGradient(0, top, 0, top + high, new int[] {0xFFFF7341, 0xFFFF7341, 0xFFE44413, 0xFFE44413}, new float[] {0, 0.5f, 0.61f, 1}, Shader.TileMode.CLAMP));
        canvas.drawRect(0, top, width, top + high, shade);
        // The whole window's picture ends where its ledge does, and `sheet` has the shadow.
        if (scene == Scene.VISOR) under(canvas, width, top + high);
    }

    /** The wall under the ledge, in its shadow. */
    private void under(Canvas canvas, int width, float top) {
        shadow(canvas, 0, top, width, 46, 0x5C);
    }

    /** A shadow falling down the wall, and gone after so many dp. */
    private void shadow(Canvas canvas, float left, float top, float right, float dps, int strength) {
        shade.setShader(new LinearGradient(0, top, 0, top + dps * dp, strength << 24 | SHADE, SHADE, Shader.TileMode.CLAMP));
        canvas.drawRect(left, top, right, top + dps * dp, shade);
    }

    private void lights(Canvas canvas, String said, float left, float top) {
        RectF glass = scene.glass;
        float dot = glass.height() * unit / scene.rows;
        int cols = Math.round(glass.width() * unit / dot);
        float x = left + glass.left * unit;
        float y = top + glass.top * unit;
        if (scene == Scene.VISOR) Led.glass(canvas, x, y, cols, scene.rows, dot);
        if (said.isEmpty()) return;
        int letters = Led.cols(said);
        float in = letters > cols ? glass.width() * unit / letters : dot;
        float at = x + (glass.width() * unit - letters * in) / 2;
        Led.words(canvas, said, at, y + (glass.height() * unit - Led.ROWS * in) / 2, in, false, 1);
    }

    /** The paper from the sill down to its torn edge, and the shadow it throws on the wall. */
    private void sheet(Canvas canvas, int width, float top) {
        float left = (width - scene.sheet * unit) / 2;
        float right = width - left;
        float bottom = getChildAt(0).getBottom();
        if (scene == Scene.SIGN) under(canvas, width, top);
        shadow(canvas, left, bottom, right, FOOT, 0x38);
        foot.rewind();
        foot.moveTo(left, top - 1);
        foot.lineTo(right, top - 1);
        foot.lineTo(right, bottom);
        int teeth = Math.max(1, Math.round((right - left) / (2 * TOOTH * dp)));
        float half = (right - left) / teeth / 2;
        for (int i = 0; i < teeth; i++) {
            foot.lineTo(right - (2 * i + 1) * half, bottom + TOOTH * dp);
            foot.lineTo(right - (2 * i + 2) * half, bottom);
        }
        foot.close();
        canvas.drawPath(foot, paper);
    }
}
