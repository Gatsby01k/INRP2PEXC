package com.inrp2p.app;

import android.net.Uri;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.view.View;
import android.widget.ImageView;

/**
 * Opens app.inrp2p.com as the app (ADR 0035). The launch screen, the check that the host vouches for this app, and Chrome
 * with no address bar — or, on a phone without a browser that can, a Custom Tab — are the library's.
 *
 * Three things are the app's own. The launch picture, Bhai at his window (`scripts/app-splash.ts` in the web), as wide as
 * the phone and in the middle of the same orange. Every page it opens tells the site which version of the app this is
 * ({@code ?app-version=3}) — from its icon, a deal link from Telegram, the way back from the bank SMS check — so the
 * workspace can offer a newer one to a phone that installed the file from the site: nothing updates such an app but
 * its owner. And each opening reads the rate on the home screen again, if it is there.
 */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    static final String VERSION_PARAM = "app-version";
    /** The launch picture's height for its width. */
    private static final float PICTURE = 1551f / 1080;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        betweenBars(findViewById(android.R.id.content));
        RateWidget.refreshSoon(this);
    }

    /**
     * Chrome takes the launch picture over and centres it between the phone's bars. From Android 15 this window runs under
     * them, so the picture is kept between them here too: it stays where it is when Chrome has it.
     */
    @SuppressWarnings("deprecation")
    private static void betweenBars(View wall) {
        wall.setBackgroundResource(R.color.orange);
        wall.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(0, insets.getSystemWindowInsetTop(), 0, insets.getSystemWindowInsetBottom());
            return insets;
        });
    }

    /** The picture is as wide as an upright phone; on a screen wider than it is tall it fills it instead, Bhai in the middle. */
    @Override
    protected ImageView.ScaleType getSplashImageScaleType() {
        DisplayMetrics screen = getResources().getDisplayMetrics();
        return screen.heightPixels >= screen.widthPixels * PICTURE ? ImageView.ScaleType.FIT_CENTER : ImageView.ScaleType.CENTER_CROP;
    }

    @Override
    protected Uri getLaunchingUrl() {
        return withVersion(super.getLaunchingUrl(), getString(R.string.hostName), getString(R.string.appVersion));
    }

    /**
     * A page of the app's own host, with the app's version added. Not the site's API (a sign-in's return, say, is
     * answered as it came), nor an address that already says a version, nor anything of another host.
     */
    static Uri withVersion(Uri url, String host, String version) {
        if (url == null || !"https".equals(url.getScheme()) || !host.equals(url.getHost())) return url;
        String path = url.getPath();
        if (path != null && path.startsWith("/api/")) return url;
        if (url.getQueryParameter(VERSION_PARAM) != null) return url;
        return url.buildUpon().appendQueryParameter(VERSION_PARAM, version).build();
    }
}
