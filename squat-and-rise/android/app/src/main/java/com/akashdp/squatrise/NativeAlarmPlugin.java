package com.akashdp.squatrise;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.activity.result.ActivityResult;

import org.json.JSONObject;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.app.NotificationManager;
import android.os.PowerManager;
import android.content.SharedPreferences;
import com.getcapacitor.annotation.ActivityCallback;

@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {
    private static final String PREFS = "squatRiseNativeAlarms";
    private static final String KEY_BACKGROUND_ACCESS_CONFIGURED = "backgroundAccessConfigured";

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
    public void requestAlarmBackgroundAccess(PluginCall call) {
        if (isBackgroundAccessConfigured()) {
            resolveBackgroundAccess(call, false);
            return;
        }
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager manager = getContext().getSystemService(NotificationManager.class);
            if (manager != null && !manager.canUseFullScreenIntent()) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:" + getContext().getPackageName()));
                startActivityForResult(call, settings, "fullScreenAccessResult");
                return;
            }
        }
        requestBatteryOptimizationExemption(call);
    }

    @ActivityCallback
    private void fullScreenAccessResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        requestBatteryOptimizationExemption(call);
    }

    private void requestBatteryOptimizationExemption(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager powerManager = getContext().getSystemService(PowerManager.class);
            if (powerManager != null && !powerManager.isIgnoringBatteryOptimizations(getContext().getPackageName())) {
                Intent settings = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + getContext().getPackageName()));
                startActivityForResult(call, settings, "batteryOptimizationResult");
                return;
            }
        }
        openXiaomiAutoStartSettings(call);
    }

    @ActivityCallback
    private void batteryOptimizationResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        openXiaomiAutoStartSettings(call);
    }

    private void openXiaomiAutoStartSettings(PluginCall call) {
        if ("Xiaomi".equalsIgnoreCase(Build.MANUFACTURER)) {
            Intent settings = new Intent("miui.intent.action.OP_AUTO_START")
                .addCategory(Intent.CATEGORY_DEFAULT);
            if (settings.resolveActivity(getContext().getPackageManager()) != null) {
                startActivityForResult(call, settings, "xiaomiAutoStartResult");
                return;
            }
        }
        resolveBackgroundAccess(call, false);
    }

    @ActivityCallback
    private void xiaomiAutoStartResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        resolveBackgroundAccess(call, true);
    }

    private void resolveBackgroundAccess(PluginCall call, boolean returnedFromAutoStartSettings) {
        boolean backgroundAccessGranted = hasSystemBackgroundAccess();
        boolean isXiaomi = "Xiaomi".equalsIgnoreCase(Build.MANUFACTURER);
        if (backgroundAccessGranted && !isXiaomi) {
            getContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE).edit()
                .putBoolean(KEY_BACKGROUND_ACCESS_CONFIGURED, true).apply();
        }
        JSObject result = new JSObject();
        result.put("isXiaomi", isXiaomi);
        result.put("backgroundAccessGranted", backgroundAccessGranted);
        result.put("requiresAutoStartConfirmation", returnedFromAutoStartSettings && isXiaomi && backgroundAccessGranted && !isBackgroundAccessConfigured());
        call.resolve(result);
    }

    @PluginMethod
    public void confirmXiaomiAutoStart(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        boolean granted = enabled && hasSystemBackgroundAccess();
        getContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE).edit()
            .putBoolean(KEY_BACKGROUND_ACCESS_CONFIGURED, granted).apply();
        JSObject result = new JSObject();
        result.put("backgroundAccessGranted", granted);
        call.resolve(result);
    }

    private boolean isBackgroundAccessConfigured() {
        SharedPreferences preferences = getContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE);
        if (!preferences.getBoolean(KEY_BACKGROUND_ACCESS_CONFIGURED, false)) return false;
        // Recheck the permissions Android exposes. If the user revokes either,
        // clear the saved state so setup can be requested again.
        if (!hasSystemBackgroundAccess()) {
            preferences.edit().putBoolean(KEY_BACKGROUND_ACCESS_CONFIGURED, false).apply();
            return false;
        }
        return true;
    }

    private boolean hasSystemBackgroundAccess() {
        boolean batteryAccess = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager powerManager = getContext().getSystemService(PowerManager.class);
            batteryAccess = powerManager != null && powerManager.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        boolean fullScreenAccess = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager manager = getContext().getSystemService(NotificationManager.class);
            fullScreenAccess = manager != null && manager.canUseFullScreenIntent();
        }
        return batteryAccess && fullScreenAccess;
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

    @PluginMethod
    public void beginWorkout(PluginCall call) {
        startServiceAction(call, AlarmRingingService.ACTION_BEGIN_WORKOUT, true);
    }

    @PluginMethod
    public void ringForWorkout(PluginCall call) {
        startServiceAction(call, AlarmRingingService.ACTION_RING_WORKOUT, false);
    }

    @PluginMethod
    public void setWorkoutAppForeground(PluginCall call) {
        Intent intent = new Intent(getContext(), AlarmRingingService.class)
            .setAction(AlarmRingingService.ACTION_SET_FOREGROUND)
            .putExtra("isForeground", call.getBoolean("isForeground", false));
        startServiceCompat(intent);
        call.resolve();
    }

    @PluginMethod
    public void workoutHeartbeat(PluginCall call) {
        AlarmRingingService.heartbeat(getContext());
        call.resolve();
    }

    @PluginMethod
    public void finishWorkout(PluginCall call) {
        Intent intent = new Intent(getContext(), AlarmRingingService.class)
            .setAction(AlarmRingingService.ACTION_COMPLETE_WORKOUT);
        String alarmId = call.getString("alarmId");
        if (alarmId != null) intent.putExtra(AlarmScheduler.EXTRA_ALARM_ID, alarmId);
        startServiceCompat(intent);
        call.resolve();
    }

    private void startServiceAction(PluginCall call, String action, boolean includeAlarm) {
        Intent intent = new Intent(getContext(), AlarmRingingService.class).setAction(action);
        if (includeAlarm) {
            JSObject alarm = call.getObject("alarm");
            if (alarm == null) {
                call.reject("Alarm details are required");
                return;
            }
            intent.putExtra(AlarmScheduler.EXTRA_ALARM_JSON, alarm.toString());
        }
        startServiceCompat(intent);
        call.resolve();
    }

    private void startServiceCompat(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(intent);
        else getContext().startService(intent);
    }

    @PluginMethod
    public void startRinging(PluginCall call) {
        JSObject alarm = call.getObject("alarm");
        if (alarm == null) {
            call.reject("Alarm details are required");
            return;
        }

        Intent intent = new Intent(getContext(), AlarmRingingService.class)
            .setAction(AlarmRingingService.ACTION_START)
            .putExtra(AlarmScheduler.EXTRA_ALARM_JSON, alarm.toString());
        startServiceCompat(intent);
        call.resolve();
    }
}
