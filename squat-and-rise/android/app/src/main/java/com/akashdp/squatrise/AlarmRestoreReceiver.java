package com.akashdp.squatrise;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class AlarmRestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        AlarmScheduler.restoreAlarms(context);
    }
}
