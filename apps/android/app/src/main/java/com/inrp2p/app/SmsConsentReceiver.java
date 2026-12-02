package com.inrp2p.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;

import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;

/**
 * ADR 0036: Google Play services' word that an SMS has come — or that five minutes passed with none. Declared in the
 * manifest, so it is heard even when Android has closed the app while its owner was in their bank's app; only Play
 * services can send it (the manifest asks the sender for its permission).
 *
 * An SMS is offered to the watcher when it is on screen, and otherwise announced in a notification that brings the
 * person back to it. Five minutes with none, and it watches again, until the watch's half hour is over. With no watch
 * running it does nothing at all.
 */
public class SmsConsentReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!SmsRetriever.SMS_RETRIEVED_ACTION.equals(intent.getAction())) return;
        Bundle extras = intent.getExtras();
        if (extras == null) return;
        SmsWatch watch = SmsWatch.load(context);
        if (watch == null || !watch.live()) return;
        Status status = parcel(extras, SmsRetriever.EXTRA_STATUS, Status.class);
        if (status == null) return;
        int code = status.getStatusCode();
        if (code == CommonStatusCodes.SUCCESS) {
            Intent consent = parcel(extras, SmsRetriever.EXTRA_CONSENT_INTENT, Intent.class);
            if (consent == null || !SmsCheckActivity.fromPlayServices(context, consent)) return;
            SmsCheckActivity.offer(context, watch, consent);
        } else if (code == CommonStatusCodes.TIMEOUT) {
            SmsRetriever.getClient(context).startSmsUserConsent(null);
        }
    }

    @SuppressWarnings("deprecation")
    static <T extends Parcelable> T parcel(Bundle extras, String key, Class<T> type) {
        if (Build.VERSION.SDK_INT >= 33) return extras.getParcelable(key, type);
        Object value = extras.get(key);
        return type.isInstance(value) ? type.cast(value) : null;
    }
}
