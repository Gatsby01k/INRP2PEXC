package com.inrp2p.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.TypedArray;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.text.Layout;
import android.util.AttributeSet;
import android.widget.Button;

/**
 * A key of the window (DECISIONS D-47): a raised face over its own edge, which a finger presses down. {@code black} is the
 * one to press on the orange wall, {@code white} the other one.
 */
@SuppressLint("AppCompatCustomView")
public final class KeyButton extends Button {
    private static final float DEEP = 5;
    private static final float PRESSED = 4;
    private static final float GLYPH = 22;
    private static final float GAP = 9;

    private final Paint face = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint shine = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF shape = new RectF();
    private final Drawable glyph;
    private final float dp;

    public KeyButton(Context context, AttributeSet attrs) {
        super(context, attrs);
        TypedArray given = context.obtainStyledAttributes(attrs, R.styleable.KeyButton);
        boolean white = given.getInt(R.styleable.KeyButton_tone, 0) == 1;
        glyph = given.getDrawable(R.styleable.KeyButton_glyph);
        given.recycle();
        dp = getResources().getDisplayMetrics().density;
        face.setColor(white ? 0xFFFFFFFF : 0xFF1D1815);
        edge.setColor(white ? 0xFFD8CDBB : 0xFF000000);
        shine.setColor(white ? 0xFFFFFFFF : 0x52FFFFFF);
        setBackground(null);
        setStateListAnimator(null);
        setTextColor(white ? context.getColor(R.color.ink) : 0xFFFFFFFF);
        setPadding(Math.round(12 * dp), 0, Math.round(12 * dp), 0);
    }

    @Override
    protected void drawableStateChanged() {
        super.drawableStateChanged();
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float round = 17 * dp;
        float down = isPressed() ? PRESSED * dp : 0;
        float high = getHeight() - DEEP * dp;
        shape.set(0, DEEP * dp, getWidth(), getHeight());
        canvas.drawRoundRect(shape, round, round, edge);
        // The light along the top of the face, a hair of it.
        shape.set(0, down, getWidth(), down + high);
        canvas.drawRoundRect(shape, round, round, face);
        canvas.save();
        canvas.clipRect(0, down, getWidth(), down + round);
        shape.set(0.5f * dp, down + 0.5f * dp, getWidth() - 0.5f * dp, down + high);
        shine.setStyle(Paint.Style.STROKE);
        shine.setStrokeWidth(1.2f * dp);
        canvas.drawRoundRect(shape, round, round, shine);
        canvas.restore();
        // The words stand in the middle of the face, and go down with it.
        canvas.save();
        canvas.translate(0, down - DEEP * dp / 2);
        Layout words = getLayout();
        if (glyph != null && words != null) {
            // A glyph stands before the words, and the two of them in the middle.
            float size = GLYPH * dp;
            float shift = (size + GAP * dp) / 2;
            int left = Math.round(getWidth() / 2f - words.getLineWidth(0) / 2 - shift);
            int top = Math.round((getHeight() - size) / 2);
            glyph.setBounds(left, top, left + Math.round(size), top + Math.round(size));
            glyph.draw(canvas);
            canvas.translate(shift, 0);
        }
        super.onDraw(canvas);
        canvas.restore();
    }
}
