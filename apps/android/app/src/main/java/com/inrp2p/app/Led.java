package com.inrp2p.app;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Light in dots, as on the site's signs and Bhai's visor (DECISIONS D-47). The letters are the site's own LED face, five
 * dots by seven ({@code led/font.ts}; a test of the web app holds the two alike), and a dot is drawn as the site draws
 * it: a halo, a glow, the dot and its hot middle. Sizes are in the canvas's own units; {@code dot} is the room one dot
 * takes.
 */
final class Led {
    static final int ROWS = 7;

    private static final Map<Character, String[]> FACE = new HashMap<>();

    private static void face(char letter, String rows) {
        FACE.put(letter, rows.split(" "));
    }

    static {
        face('0', ".###. #...# #..## #.#.# ##..# #...# .###.");
        face('1', "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.");
        face('2', ".###. #...# ....# ...#. ..#.. .#... #####");
        face('3', "##### ...#. ..#.. ...#. ....# #...# .###.");
        face('4', "...#. ..##. .#.#. #..#. ##### ...#. ...#.");
        face('5', "##### #.... ####. ....# ....# #...# .###.");
        face('6', "..##. .#... #.... ####. #...# #...# .###.");
        face('7', "##### ....# ...#. ..#.. .#... .#... .#...");
        face('8', ".###. #...# #...# .###. #...# #...# .###.");
        face('9', ".###. #...# #...# .#### ....# ...#. .##..");
        face('A', ".###. #...# #...# ##### #...# #...# #...#");
        face('B', "####. #...# #...# ####. #...# #...# ####.");
        face('C', ".###. #...# #.... #.... #.... #...# .###.");
        face('D', "####. #...# #...# #...# #...# #...# ####.");
        face('E', "##### #.... #.... ####. #.... #.... #####");
        face('F', "##### #.... #.... ####. #.... #.... #....");
        face('G', ".###. #...# #.... #.### #...# #...# .####");
        face('H', "#...# #...# #...# ##### #...# #...# #...#");
        face('I', "### .#. .#. .#. .#. .#. ###");
        face('J', "..### ...#. ...#. ...#. ...#. #..#. .##..");
        face('K', "#...# #..#. #.#.. ##... #.#.. #..#. #...#");
        face('L', "#.... #.... #.... #.... #.... #.... #####");
        face('M', "#...# ##.## #.#.# #.#.# #...# #...# #...#");
        face('N', "#...# #...# ##..# #.#.# #..## #...# #...#");
        face('O', ".###. #...# #...# #...# #...# #...# .###.");
        face('P', "####. #...# #...# ####. #.... #.... #....");
        face('Q', ".###. #...# #...# #...# #.#.# #..#. .##.#");
        face('R', "####. #...# #...# ####. #.#.. #..#. #...#");
        face('S', ".#### #.... #.... .###. ....# ....# ####.");
        face('T', "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..");
        face('U', "#...# #...# #...# #...# #...# #...# .###.");
        face('V', "#...# #...# #...# #...# #...# .#.#. ..#..");
        face('W', "#...# #...# #...# #.#.# #.#.# #.#.# .#.#.");
        face('X', "#...# #...# .#.#. ..#.. .#.#. #...# #...#");
        face('Y', "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..");
        face('Z', "##### ....# ...#. ..#.. .#... #.... #####");
        face('₹', "##### ...#. ##### ..#.. ##... .##.. ...##");
        face('.', ". . . . . . #");
        face(',', ".. .. .. .. .. .# #.");
        face(':', ". . # . . # .");
        face('-', "... ... ... ### ... ... ...");
        face('%', "##..# ##.#. ...#. ..#.. .#... .#.## #..##");
        face('=', "... ... ### ... ### ... ...");
        face('▲', "..... ..#.. .###. ##### ..... ..... .....");
        face('▼', "..... ..... ##### .###. ..#.. ..... .....");
    }

    /** How a dot is lit: the colour and the width of each layer, in dots. Small ones stand closer, so words stay words. */
    private static final int[] LIGHT = {0x26FF703A, 0x42FF703A, 0xFFFF8A5C, 0xEBFFD6BE};
    private static final float[] WIDE = {2.5f, 1.5f, 0.7f, 0.32f};
    private static final int[] LIGHT_SMALL = {0x21FF703A, 0x57FF703A, 0xFFFF8A5C, 0xEBFFD6BE};
    private static final float[] WIDE_SMALL = {3.6f, 1.9f, 0.98f, 0.62f};
    /** A dark dot of the glass, and one under the day's line. */
    private static final int OFF = 0x2BFF501E;
    private static final int DIM = 0x5CFF642D;

    private Led() {
    }

    /** How many dots wide the words are. */
    static int cols(String words) {
        int at = 0;
        for (char letter : words.toUpperCase(Locale.ROOT).toCharArray()) at += width(letter) + 1;
        return Math.max(0, at - 1);
    }

    private static int width(char letter) {
        String[] rows = FACE.get(letter);
        return rows == null ? 3 : rows[0].length();
    }

    /** The words lit from {@code left}, {@code top}; a letter the face lacks is a gap. {@code strength} is 0 to 1. */
    static void words(Canvas canvas, String words, float left, float top, float dot, boolean small, float strength) {
        Path[] layers = layers();
        float[] wide = small ? WIDE_SMALL : WIDE;
        int at = 0;
        for (char letter : words.toUpperCase(Locale.ROOT).toCharArray()) {
            String[] rows = FACE.get(letter);
            if (rows != null) {
                for (int y = 0; y < ROWS; y++) {
                    for (int x = 0; x < rows[y].length(); x++) {
                        if (rows[y].charAt(x) == '#') add(layers, wide, left + (at + x + 0.5f) * dot, top + (y + 0.5f) * dot, dot);
                    }
                }
            }
            at += width(letter) + 1;
        }
        light(canvas, layers, small, strength);
    }

    /** The glass's own dark dots, {@code cols} by {@code rows}. */
    static void glass(Canvas canvas, float left, float top, int cols, int rows, float dot) {
        Path off = new Path();
        for (int y = 0; y < rows; y++) {
            for (int x = 0; x < cols; x++) off.addCircle(left + (x + 0.5f) * dot, top + (y + 0.5f) * dot, 0.34f * dot, Path.Direction.CW);
        }
        fill(canvas, off, OFF, 1);
    }

    /** The day's line on {@code cols} by {@code rows} dots: lit where the rate stood, dim under it, dark over it. */
    static void line(Canvas canvas, List<Double> values, float left, float top, int cols, int rows, float dot, float strength) {
        double low = Double.MAX_VALUE;
        double high = -Double.MAX_VALUE;
        for (double value : values) {
            low = Math.min(low, value);
            high = Math.max(high, value);
        }
        double span = high - low;
        Path[] layers = layers();
        Path dim = new Path();
        Path off = new Path();
        for (int x = 0; x < cols; x++) {
            double value = values.get((int) Math.round((double) x / (cols - 1) * (values.size() - 1)));
            // A day that did not move is a level line in the middle, not one along the foot.
            int lit = span == 0 ? rows / 2 : (int) Math.round((1 - (value - low) / span) * (rows - 1));
            for (int y = 0; y < rows; y++) {
                float cx = left + (x + 0.5f) * dot;
                float cy = top + (y + 0.5f) * dot;
                if (y == lit) add(layers, WIDE_SMALL, cx, cy, dot);
                else (y > lit ? dim : off).addCircle(cx, cy, 0.31f * dot, Path.Direction.CW);
            }
        }
        fill(canvas, off, OFF, 1);
        fill(canvas, dim, DIM, strength);
        light(canvas, layers, true, strength);
    }

    private static Path[] layers() {
        return new Path[] {new Path(), new Path(), new Path(), new Path()};
    }

    private static void add(Path[] layers, float[] wide, float x, float y, float dot) {
        for (int i = 0; i < layers.length; i++) layers[i].addCircle(x, y, wide[i] * dot / 2, Path.Direction.CW);
    }

    // One path to a layer: where two halos meet they are one light, not two on top of each other.
    private static void light(Canvas canvas, Path[] layers, boolean small, float strength) {
        for (int i = 0; i < layers.length; i++) fill(canvas, layers[i], (small ? LIGHT_SMALL : LIGHT)[i], strength);
    }

    private static void fill(Canvas canvas, Path path, int color, float strength) {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(color);
        paint.setAlpha(Math.round((color >>> 24) * strength));
        canvas.drawPath(path, paint);
    }
}
