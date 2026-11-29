package com.inrp2p.app;

/**
 * Opens app.inrp2p.com as the app (ADR 0035). Everything is the library's: the launch screen in the mark's orange, the
 * check that the host vouches for this app, and Chrome with no address bar — or, on a phone without a browser that can,
 * a Custom Tab.
 */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
}
