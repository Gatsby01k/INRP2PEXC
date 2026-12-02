# INRP2P for Android — release shrinking rules, beside Android's optimised defaults.

# No debug logging in a release build, ours or a library's. The TWA library logs the address it opens at debug level,
# and the bank's SMS goes back to the deal page inside that address (ADR 0036): it must not sit in the phone's log.
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
