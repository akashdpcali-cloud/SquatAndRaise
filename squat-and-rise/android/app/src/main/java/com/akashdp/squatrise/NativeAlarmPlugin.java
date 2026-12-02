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
import android.content.Context;
import android.content.pm.PackageManager;
import android.Manifest;
import android.app.AlarmManager;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.annotation.ActivityCallback;

@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {
    private static final String PREFS = "squatRiseNativeAlarms";
    private static final String KEY_BACKGROUND_ACCESS_CONFIGURED = "backgroundAccessConfigured";
    private static final String KEY_XIAOMI_AUTOSTART_CONFIGURED = "xiaomiAutoStartConfigured";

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
        result.put("requiresAutoStartConfirmation", returnedFromAutoStartSettings && isXiaomi && backgroundAccessGranted &&
            !getContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
                .getBoolean(KEY_XIAOMI_AUTOSTART_CONFIGURED, false));
        call.resolve(result);
    }

    @PluginMethod
    public void confirmXiaomiAutoStart(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        SharedPreferences preferences = getContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE);
        boolean backgroundAccessGranted = enabled && hasSystemBackgroundAccess();
        preferences.edit()
            .putBoolean(KEY_XIAOMI_AUTOSTART_CONFIGURED, enabled)
            .putBoolean(KEY_BACKGROUND_ACCESS_CONFIGURED, backgroundAccessGranted)
            .apply();
        JSObject result = new JSObject();
        result.put("backgroundAccessGranted", backgroundAccessGranted);
        call.resolve(result);
    }

    @PluginMethod
    public void getPermissionStatuses(PluginCall call) {
        Context context = getContext();
        boolean exactAlarmsAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.S;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager alarmManager = context.getSystemService(AlarmManager.class);
            exactAlarmsAllowed = alarmManager != null && alarmManager.canScheduleExactAlarms();
        }
        boolean fullScreenAllowed = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            fullScreenAllowed = manager != null && manager.canUseFullScreenIntent();
        }
        boolean batteryAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.M;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager power = context.getSystemService(PowerManager.class);
            batteryAllowed = power != null && power.isIgnoringBatteryOptimizations(context.getPackageName());
        }
        boolean cameraAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
            context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSObject result = new JSObject();
        result.put("isAndroid", true);
        result.put("isXiaomi", "Xiaomi".equalsIgnoreCase(Build.MANUFACTURER));
        result.put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled());
        result.put("exactAlarms", exactAlarmsAllowed);
        result.put("fullScreen", fullScreenAllowed);
        result.put("battery", batteryAllowed);
        result.put("autostart", !"Xiaomi".equalsIgnoreCase(Build.MANUFACTURER) ||
            preferences.getBoolean(KEY_XIAOMI_AUTOSTART_CONFIGURED, false));
        result.put("camera", cameraAllowed);
        call.resolve(result);
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        String permission = call.getString("permission", "app");
        Context context = getContext();
        Intent settings;
        if ("exactAlarms".equals(permission) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            settings = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + context.getPackageName()));
        } else if ("fullScreen".equals(permission) && Build.VERSION.SDK_INT >= 34) {
            settings = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                Uri.parse("package:" + context.getPackageName()));
        } else if ("battery".equals(permission) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager power = context.getSystemService(PowerManager.class);
            if (power != null && !power.isIgnoringBatteryOptimizations(context.getPackageName())) {
                settings = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + context.getPackageName()));
            } else {
                settings = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            }
        } else if ("autostart".equals(permission) && "Xiaomi".equalsIgnoreCase(Build.MANUFACTURER)) {
            settings = new Intent("miui.intent.action.OP_AUTO_START").addCategory(Intent.CATEGORY_DEFAULT);
            if (settings.resolveActivity(context.getPackageManager()) != null) {
                startActivityForResult(call, settings, "permissionAutoStartResult");
                return;
            }
            settings = appDetailsSettings();
        } else if ("notifications".equals(permission)) {
            settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        } else {
            settings = appDetailsSettings();
        }

        if (settings.resolveActivity(context.getPackageManager()) == null) settings = appDetailsSettings();
        try {
            context.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            JSObject result = new JSObject();
            result.put("opened", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not open permission settings", error);
        }
    }

    @ActivityCallback
    private void permissionAutoStartResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject response = new JSObject();
        response.put("returnedFromAutoStartSettings", true);
        call.resolve(response);
    }

    private Intent appDetailsSettings() {
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + getContext().getPackageName()));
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
        if ("Xiaomi".equalsIgnoreCase(Build.MANUFACTURER) &&
            !preferences.getBoolean(KEY_XIAOMI_AUTOSTART_CONFIGURED, false)) {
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
