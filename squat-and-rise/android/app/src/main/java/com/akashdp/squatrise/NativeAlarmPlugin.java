package com.akashdp.squatrise;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.app.NotificationManager;

@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {
    @PluginMethod
    public void replaceAlarms(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        if (alarms == null) {
            call.reject("Alarm list is required");
            return;
        }
        try {
            boolean exactAllowed = AlarmScheduler.replaceAlarms(getContext(), alarms);
            JSObject result = new JSObject();
            result.put("exactAlarmAllowed", exactAllowed);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not schedule alarms", error);
        }
    }

    @PluginMethod
    public void requestFullScreenIntentAccess(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34) {
            call.resolve();
            return;
        }
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        if (manager == null || manager.canUseFullScreenIntent()) {
            call.resolve();
            return;
        }
        Intent settings = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
            Uri.parse("package:" + getContext().getPackageName()));
        getActivity().startActivity(settings);
        call.resolve();
    }

    @PluginMethod
    public void getRingingAlarm(PluginCall call) {
        JSONObject alarm = AlarmRingingService.getActiveAlarm(getContext());
        JSObject result = new JSObject();
        try {
            result.put("alarm", alarm == null ? null : new JSObject(alarm.toString()));
            call.resolve(result);
        } catch (org.json.JSONException error) {
            call.reject("Could not read the ringing alarm", error);
        }
    }

    @PluginMethod
    public void stopRinging(PluginCall call) {
        String alarmId = call.getString("alarmId");
        android.content.Intent intent = new android.content.Intent(getContext(), AlarmRingingService.class)
            .setAction(AlarmRingingService.ACTION_STOP);
        if (alarmId != null) intent.putExtra(AlarmScheduler.EXTRA_ALARM_ID, alarmId);
        getContext().startService(intent);
        call.resolve();
    }
}
