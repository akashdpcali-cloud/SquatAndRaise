package com.akashdp.squatrise;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONObject;

public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        if (AlarmScheduler.ACTION_FIRE.equals(intent.getAction())) {
            String alarmId = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID);
            JSONObject alarm = alarmId == null ? null : AlarmScheduler.findAlarm(context, alarmId);
            if (alarm == null || !alarm.optBoolean("isOn", false)) return;

            AlarmScheduler.restoreAlarms(context);
            Intent service = new Intent(context, AlarmRingingService.class)
                .setAction(AlarmRingingService.ACTION_START)
                .putExtra(AlarmScheduler.EXTRA_ALARM_JSON, alarm.toString());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(service);
            } else {
                context.startService(service);
            }
            return;
        }

        AlarmScheduler.restoreAlarms(context);
    }
}
