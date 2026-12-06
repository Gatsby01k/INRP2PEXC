package com.inrp2p.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** ADR 0047: "Later" on a call from Bhai — the ringing stops, and the note it was about stays in the shade. */
public class CallReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (BhaiCall.ACTION_LATER.equals(intent.getAction())) BhaiCall.hangUp(context);
    }
}
