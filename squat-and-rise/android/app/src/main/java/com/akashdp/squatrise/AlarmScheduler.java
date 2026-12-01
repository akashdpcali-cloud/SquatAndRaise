package com.akashdp.squatrise;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class AlarmScheduler {
    static final String ACTION_FIRE = "com.akashdp.squatrise.ACTION_FIRE_ALARM";
    static final String EXTRA_ALARM_ID = "alarmId";
    static final String EXTRA_ALARM_JSON = "alarmJson";
    private static final String PREFS = "squatRiseNativeAlarms";
    private static final String KEY_ALARMS = "alarms";
    private static final Pattern TIME_PATTERN =
        Pattern.compile("^(\\d{1,2}):(\\d{2})\\s*(AM|PM)$", Pattern.CASE_INSENSITIVE);

    private AlarmScheduler() {}

    static boolean replaceAlarms(Context context, JSONArray alarms) throws JSONException {
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray previous = new JSONArray(preferences.getString(KEY_ALARMS, "[]"));
        cancelPendingAlarms(context, previous);
        preferences.edit().putString(KEY_ALARMS, alarms.toString()).apply();

        boolean exactAllowed = canScheduleExactAlarms(context);
        for (int index = 0; index < alarms.length(); index += 1) {
            JSONObject alarm = alarms.optJSONObject(index);
            if (alarm != null) scheduleNext(context, alarm, exactAllowed);
        }
        return exactAllowed;
    }

    static void restoreAlarms(Context context) {
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray alarms = new JSONArray(preferences.getString(KEY_ALARMS, "[]"));
            boolean exactAllowed = canScheduleExactAlarms(context);
            for (int index = 0; index < alarms.length(); index += 1) {
                JSONObject alarm = alarms.optJSONObject(index);
                if (alarm != null) scheduleNext(context, alarm, exactAllowed);
            }
        } catch (JSONException error) {
            error.printStackTrace();
        }
    }

    static JSONObject findAlarm(Context context, String alarmId) {
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray alarms = new JSONArray(preferences.getString(KEY_ALARMS, "[]"));
            for (int index = 0; index < alarms.length(); index += 1) {
                JSONObject alarm = alarms.optJSONObject(index);
                if (alarm != null && alarmId.equals(String.valueOf(alarm.opt("id")))) {
                    return alarm;
                }
            }
        } catch (JSONException error) {
            error.printStackTrace();
        }
        return null;
    }

    static int notificationId(String alarmId) {
        int value = alarmId.hashCode() & 0x3fffffff;
        return value == 0 ? 1 : value;
    }

    static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return manager != null && manager.canScheduleExactAlarms();
    }

    private static void cancelPendingAlarms(Context context, JSONArray alarms) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;

        for (int index = 0; index < alarms.length(); index += 1) {
            JSONObject alarm = alarms.optJSONObject(index);
            if (alarm == null) continue;
            String alarmId = String.valueOf(alarm.opt("id"));
            PendingIntent pending = firePendingIntent(context, alarmId, PendingIntent.FLAG_NO_CREATE);
            if (pending != null) {
                manager.cancel(pending);
                pending.cancel();
            }
        }
    }

    private static void scheduleNext(Context context, JSONObject alarm, boolean exactAllowed) {
        if (!alarm.optBoolean("isOn", false)) return;

        String alarmId = String.valueOf(alarm.opt("id"));
        long triggerAt = nextTriggerAt(alarm);
        if (triggerAt <= 0) return;

        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;

        PendingIntent fireIntent = firePendingIntent(context, alarmId, PendingIntent.FLAG_UPDATE_CURRENT);
        if (fireIntent == null) return;

        if (exactAllowed) {
            PendingIntent showIntent = showPendingIntent(context, alarmId);
            manager.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAt, showIntent), fireIntent);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, fireIntent);
        } else {
            manager.set(AlarmManager.RTC_WAKEUP, triggerAt, fireIntent);
        }
    }

    private static long nextTriggerAt(JSONObject alarm) {
        Matcher match = TIME_PATTERN.matcher(alarm.optString("time", ""));
        JSONArray frequency = alarm.optJSONArray("frequency");
        if (!match.matches() || frequency == null) return -1;

        int hour = Integer.parseInt(match.group(1)) % 12;
        int minute = Integer.parseInt(match.group(2));
        if ("PM".equalsIgnoreCase(match.group(3))) hour += 12;

        Calendar now = Calendar.getInstance();
        now.set(Calendar.SECOND, 0);
        now.set(Calendar.MILLISECOND, 0);

        for (int offset = 0; offset <= 7; offset += 1) {
            Calendar candidate = (Calendar) now.clone();
            candidate.add(Calendar.DAY_OF_YEAR, offset);
            candidate.set(Calendar.HOUR_OF_DAY, hour);
            candidate.set(Calendar.MINUTE, minute);
            int dayIndex = candidate.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY;
            if (frequency.optBoolean(dayIndex, false) && candidate.getTimeInMillis() > now.getTimeInMillis()) {
                return candidate.getTimeInMillis();
            }
        }
        return -1;
    }

    private static PendingIntent firePendingIntent(Context context, String alarmId, int flag) {
        Intent intent = new Intent(context, AlarmReceiver.class)
            .setAction(ACTION_FIRE)
            .putExtra(EXTRA_ALARM_ID, alarmId);
        return PendingIntent.getBroadcast(
            context,
            notificationId(alarmId),
            intent,
            flag | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static PendingIntent showPendingIntent(Context context, String alarmId) {
        Intent intent = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_ALARM_ID, alarmId);
        return PendingIntent.getActivity(
            context,
            notificationId(alarmId) + 1,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
