package com.inrp2p.app;

import android.app.Activity;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetHostView;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.widget.LinearLayout;
import android.widget.ScrollView;

import java.util.ArrayList;
import java.util.List;

/**
 * Debug builds only: the rate widget as a launcher holds it, at every size it can be dragged to, so one picture shows
 * them all. It binds widgets, which Android allows by hand: {@code adb shell appwidget grantbind --package com.inrp2p.app}.
 */
public class WidgetWall extends Activity {
    /** Across and down, in dp: two cells by two, then wider, then taller. */
    private static final int[][] SIZES = {{110, 110}, {168, 164}, {250, 110}, {344, 110}, {344, 164}, {344, 300}};

    private AppWidgetHost launcher;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        launcher = new AppWidgetHost(getApplicationContext(), 1);
        launcher.deleteHost();
        LinearLayout wall = new LinearLayout(this);
        wall.setOrientation(LinearLayout.VERTICAL);
        wall.setPadding(px(16), px(48), px(16), px(48));
        LinearLayout row = null;
        int across = 0;
        for (int[] size : SIZES) {
            if (row == null || across + size[0] > 344) {
                row = new LinearLayout(this);
                wall.addView(row);
                across = 0;
            }
            LinearLayout.LayoutParams room = new LinearLayout.LayoutParams(px(size[0]), px(size[1]));
            room.setMargins(0, 0, px(12), px(12));
            row.addView(widget(size[0], size[1]), room);
            across += size[0] + 12;
        }
        ScrollView all = new ScrollView(this);
        all.setBackgroundColor(0xFF24465F);
        all.addView(wall);
        setContentView(all);
    }

    @Override
    protected void onStart() {
        super.onStart();
        launcher.startListening();
    }

    @Override
    protected void onStop() {
        launcher.stopListening();
        super.onStop();
    }

    private AppWidgetHostView widget(int wide, int high) {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        int id = launcher.allocateAppWidgetId();
        Bundle size = new Bundle();
        size.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, wide);
        size.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, wide);
        size.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, high);
        size.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, high);
        if (Build.VERSION.SDK_INT >= 31) {
            size.putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, new ArrayList<>(List.of(new SizeF(wide, high))));
        }
        if (!manager.bindAppWidgetIdIfAllowed(id, new ComponentName(this, RateWidget.class), size)) {
            throw new IllegalStateException("adb shell appwidget grantbind --package " + getPackageName());
        }
        AppWidgetHostView view = launcher.createView(getApplicationContext(), id, manager.getAppWidgetInfo(id));
        view.setPadding(0, 0, 0, 0);
        return view;
    }

    private int px(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }
}
