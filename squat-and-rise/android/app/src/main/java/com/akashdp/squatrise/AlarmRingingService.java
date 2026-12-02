package com.akashdp.squatrise;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.VibrationAttributes;
import android.os.Vibrator;
import android.os.VibratorManager;

import androidx.core.app.NotificationCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class AlarmRingingService extends Service {
    static final String ACTION_START = "com.akashdp.squatrise.ACTION_START_RINGING";
    static final String ACTION_STOP = "com.akashdp.squatrise.ACTION_STOP_RINGING";
    static final String ACTION_BEGIN_WORKOUT = "com.akashdp.squatrise.ACTION_BEGIN_WORKOUT";
    static final String ACTION_RING_WORKOUT = "com.akashdp.squatrise.ACTION_RING_WORKOUT";
    static final String ACTION_SET_FOREGROUND = "com.akashdp.squatrise.ACTION_SET_FOREGROUND";
    static final String ACTION_COMPLETE_WORKOUT = "com.akashdp.squatrise.ACTION_COMPLETE_WORKOUT";
    static final String CHANNEL_ID = "squat-rise-workout-monitor-v2";
    private static final String RING_CHANNEL_ID = "squat-rise-ringing-alarm-v3";
    private static final String PREFS = "squatRiseNativeAlarms";
    private static final String KEY_ACTIVE_ALARM = "activeAlarm";
    private static final String KEY_WORKOUT_ACTIVE = "workoutActive";
    private static final String KEY_IS_RINGING = "isRinging";
    private static final String KEY_APP_FOREGROUND = "appForeground";
    private static final String KEY_LAST_HEARTBEAT = "lastWorkoutHeartbeat";
    private static final String KEY_ORIGINAL_ALARM_VOLUME = "originalAlarmVolume";
    private static final long HEARTBEAT_TIMEOUT_MS = 8000;
    private static final long VOLUME_GUARD_INTERVAL_MS = 250;
    private static final int NOTIFICATION_ID = 746201;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable watchdog = new Runnable() {
        @Override public void run() {
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            if (!prefs.getBoolean(KEY_WORKOUT_ACTIVE, false)) return;
            long heartbeat = prefs.getLong(KEY_LAST_HEARTBEAT, 0L);
            boolean appForeground = prefs.getBoolean(KEY_APP_FOREGROUND, false);
            if (!prefs.getBoolean(KEY_IS_RINGING, false) &&
                (!appForeground || heartbeat == 0L || System.currentTimeMillis() - heartbeat > HEARTBEAT_TIMEOUT_MS)) {
                setRinging(true);
            }
            handler.postDelayed(this, 2000);
        }
    };
    private final Runnable volumeGuard = new Runnable() {
        @Override public void run() {
            if (!getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_IS_RINGING, false)) return;
            forceFullAlarmVolume();
            handler.postDelayed(this, VOLUME_GUARD_INTERVAL_MS);
        }
    };

    private MediaPlayer mediaPlayer;
    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private volatile Vibrator vibrator;
    private volatile ScheduledExecutorService vibrationScheduler;
    private String activeAlarmId;

    @Override public void onCreate() {
        super.onCreate();
        createSilentChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (intent == null && prefs.getBoolean(KEY_WORKOUT_ACTIVE, false)) {
            prefs.edit().putBoolean(KEY_IS_RINGING, true).putBoolean(KEY_APP_FOREGROUND, false).apply();
            ensureForeground();
            startAlarmPlayback();
            scheduleWatchdog();
            return START_STICKY;
        }
        if (ACTION_COMPLETE_WORKOUT.equals(action) || ACTION_STOP.equals(action)) {
            String requestedId = intent == null ? null : intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID);
            finishAlarm(requestedId);
            return START_NOT_STICKY;
        }
        if (ACTION_BEGIN_WORKOUT.equals(action)) {
            String json = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_JSON);
            if (json != null) prefs.edit().putString(KEY_ACTIVE_ALARM, json).apply();
            prefs.edit().putBoolean(KEY_WORKOUT_ACTIVE, true)
                .putBoolean(KEY_IS_RINGING, false)
                .putBoolean(KEY_APP_FOREGROUND, true)
                .putLong(KEY_LAST_HEARTBEAT, System.currentTimeMillis()).apply();
            releasePlayback();
            ensureForeground();
            scheduleWatchdog();
            return START_STICKY;
        }
        if (ACTION_RING_WORKOUT.equals(action)) {
            setRinging(true);
            return START_STICKY;
        }
        if (ACTION_SET_FOREGROUND.equals(action)) {
            boolean foreground = intent.getBooleanExtra("isForeground", false);
            prefs.edit().putBoolean(KEY_APP_FOREGROUND, foreground).apply();
            if (!foreground && prefs.getBoolean(KEY_WORKOUT_ACTIVE, false)) setRinging(true);
            else if (prefs.getBoolean(KEY_WORKOUT_ACTIVE, false)) {
                ensureForeground();
                if (foreground && !prefs.getBoolean(KEY_IS_RINGING, false)) {
                    prefs.edit().putLong(KEY_LAST_HEARTBEAT, System.currentTimeMillis()).apply();
                } else if (prefs.getBoolean(KEY_IS_RINGING, false) && mediaPlayer == null) {
                    startAlarmPlayback();
                }
            }
            return START_STICKY;
        }

        String alarmJson = intent == null ? prefs.getString(KEY_ACTIVE_ALARM, null)
            : intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_JSON);
        if (alarmJson == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            JSONObject alarm = new JSONObject(alarmJson);
            activeAlarmId = String.valueOf(alarm.opt("id"));
            prefs.edit().putString(KEY_ACTIVE_ALARM, alarm.toString())
                .putBoolean(KEY_WORKOUT_ACTIVE, false).putBoolean(KEY_IS_RINGING, true).apply();
            ensureForeground();
            startAlarmPlayback();
        } catch (JSONException error) {
            error.printStackTrace();
            stopSelf();
        }
        return START_STICKY;
    }

    static JSONObject getActiveAlarm(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_IS_RINGING, false)) return null;
        String json = prefs.getString(KEY_ACTIVE_ALARM, null);
        try { return json == null ? null : new JSONObject(json); }
        catch (JSONException error) { return null; }
    }

    static void heartbeat(Context context) {
        context.getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putLong(KEY_LAST_HEARTBEAT, System.currentTimeMillis()).apply();
    }

    private JSONObject getAlarm() {
        String json = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_ACTIVE_ALARM, null);
        try { return json == null ? null : new JSONObject(json); }
        catch (JSONException error) { return null; }
    }

    private void ensureForeground() {
        JSONObject alarm = getAlarm();
        if (alarm == null) return;
        activeAlarmId = String.valueOf(alarm.opt("id"));
        boolean ringing = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_IS_RINGING, false);
        Notification notification = buildNotification(alarm, ringing);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else startForeground(NOTIFICATION_ID, notification);
    }

    private Notification buildNotification(JSONObject alarm, boolean ringing) {
        String id = String.valueOf(alarm.opt("id"));
        Intent openApp = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(AlarmScheduler.EXTRA_ALARM_ID, id);
        PendingIntent contentIntent = PendingIntent.getActivity(this, AlarmScheduler.notificationId(id) + 2,
            openApp, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String title = alarm.optString("title", "Squat & Rise");
        return new NotificationCompat.Builder(this, ringing ? RING_CHANNEL_ID : CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(ringing ? title : "Workout in progress")
            .setContentText(ringing ? "Complete " + alarm.optInt("reps", 5) + " reps to dismiss" : "Return to Squat & Rise to continue")
            .setCategory(NotificationCompat.CATEGORY_ALARM).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_MAX).setOngoing(true).setAutoCancel(false).setSilent(true)
            .setContentIntent(contentIntent).setFullScreenIntent(ringing ? contentIntent : null, ringing).build();
    }

    private void createSilentChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel monitorChannel = new NotificationChannel(CHANNEL_ID, "Workout alarm monitoring", NotificationManager.IMPORTANCE_LOW);
        monitorChannel.setDescription("Quiet notification while a workout is in progress");
        monitorChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        monitorChannel.setSound(null, null);
        monitorChannel.enableVibration(false);
        manager.createNotificationChannel(monitorChannel);

        NotificationChannel ringingChannel = new NotificationChannel(RING_CHANNEL_ID, "Squat & Rise alarm", NotificationManager.IMPORTANCE_HIGH);
        ringingChannel.setDescription("Alarm alert; the alarm service manages its vibration pulses");
        ringingChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ringingChannel.setSound(null, null);
        ringingChannel.enableVibration(false);
        manager.createNotificationChannel(ringingChannel);
    }

    private void scheduleWatchdog() {
        handler.removeCallbacks(watchdog);
        handler.postDelayed(watchdog, 2000);
    }

    private void setRinging(boolean ringing) {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_WORKOUT_ACTIVE, false)) return;
        boolean wasRinging = prefs.getBoolean(KEY_IS_RINGING, false);
        prefs.edit().putBoolean(KEY_IS_RINGING, ringing).apply();
        ensureForeground();
        if (ringing && (!wasRinging || mediaPlayer == null)) startAlarmPlayback();
        else if (!ringing && wasRinging) releasePlayback();
    }

    private void finishAlarm(String requestedId) {
        if (requestedId != null && activeAlarmId != null && !requestedId.equals(activeAlarmId)) return;
        handler.removeCallbacks(watchdog);
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_ACTIVE_ALARM)
            .putBoolean(KEY_WORKOUT_ACTIVE, false).putBoolean(KEY_IS_RINGING, false)
            .putBoolean(KEY_APP_FOREGROUND, false).remove(KEY_LAST_HEARTBEAT).apply();
        stopForeground(STOP_FOREGROUND_REMOVE);
        releasePlayback();
        stopSelf();
    }

    private void startAlarmPlayback() {
        releasePlayback();
        forceFullAlarmVolume();
        handler.removeCallbacks(volumeGuard);
        handler.post(volumeGuard);
        startAlarmVibration();
        PowerManager power = getSystemService(PowerManager.class);
        if (power != null) {
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SquatRise:AlarmAudio");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire();
        }
        AudioAttributes attributes = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        requestAlarmAudioFocus(attributes);
        try (AssetFileDescriptor sound = getResources().openRawResourceFd(R.raw.sunlight)) {
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setAudioAttributes(attributes);
            mediaPlayer.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            mediaPlayer.setDataSource(sound.getFileDescriptor(), sound.getStartOffset(), sound.getLength());
            mediaPlayer.setLooping(true);
            mediaPlayer.setOnPreparedListener(MediaPlayer::start);
            mediaPlayer.prepareAsync();
        } catch (Exception error) { error.printStackTrace(); releasePlayback(); }
    }

    private void startAlarmVibration() {
        stopAlarmVibration();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager manager = getSystemService(VibratorManager.class);
            vibrator = manager == null ? null : manager.getDefaultVibrator();
        } else {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        }
        if (vibrator == null || !vibrator.hasVibrator()) return;
        vibrationScheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "SquatRiseAlarmVibration");
            thread.setDaemon(true);
            return thread;
        });
        vibrationScheduler.scheduleAtFixedRate(() -> {
            if (!getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_IS_RINGING, false)) {
                stopAlarmVibration();
                return;
            }
            Vibrator activeVibrator = vibrator;
            if (activeVibrator == null || !activeVibrator.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                activeVibrator.vibrate(
                    VibrationEffect.createOneShot(900, VibrationEffect.DEFAULT_AMPLITUDE),
                    VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM)
                );
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                activeVibrator.vibrate(VibrationEffect.createOneShot(900, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                activeVibrator.vibrate(900);
            }
        }, 0, 2, TimeUnit.SECONDS);
    }

    private synchronized void stopAlarmVibration() {
        ScheduledExecutorService scheduler = vibrationScheduler;
        vibrationScheduler = null;
        if (scheduler != null) scheduler.shutdownNow();
        Vibrator activeVibrator = vibrator;
        vibrator = null;
        if (activeVibrator != null) activeVibrator.cancel();
    }

    private void requestAlarmAudioFocus(AudioAttributes attributes) {
        audioManager = getSystemService(AudioManager.class);
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attributes)
                .setAcceptsDelayedFocusGain(true).setOnAudioFocusChangeListener(change -> {}).build();
            audioManager.requestAudioFocus(audioFocusRequest);
        } else audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN);
    }

    private void forceFullAlarmVolume() {
        if (audioManager == null) audioManager = getSystemService(AudioManager.class);
        if (audioManager == null || audioManager.isVolumeFixed()) return;
        SharedPreferences preferences = getSharedPreferences(PREFS, MODE_PRIVATE);
        try {
            int stream = AudioManager.STREAM_ALARM;
            if (!preferences.contains(KEY_ORIGINAL_ALARM_VOLUME)) {
                preferences.edit().putInt(KEY_ORIGINAL_ALARM_VOLUME, audioManager.getStreamVolume(stream)).apply();
            }
            int maximumVolume = audioManager.getStreamMaxVolume(stream);
            if (maximumVolume > 0 && audioManager.getStreamVolume(stream) < maximumVolume) {
                audioManager.setStreamVolume(stream, maximumVolume, 0);
            }
        } catch (SecurityException | IllegalArgumentException error) {
            android.util.Log.w("SquatRiseAlarm", "Could not set the alarm stream to full volume", error);
        }
    }

    private void restoreAlarmVolume() {
        SharedPreferences preferences = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!preferences.contains(KEY_ORIGINAL_ALARM_VOLUME)) return;
        if (audioManager == null) audioManager = getSystemService(AudioManager.class);
        if (audioManager == null) return;
        int originalVolume = preferences.getInt(KEY_ORIGINAL_ALARM_VOLUME, -1);
        try {
            if (!audioManager.isVolumeFixed() && originalVolume >= 0) {
                int maximumVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                audioManager.setStreamVolume(AudioManager.STREAM_ALARM, Math.min(originalVolume, maximumVolume), 0);
            }
            preferences.edit().remove(KEY_ORIGINAL_ALARM_VOLUME).apply();
        } catch (SecurityException | IllegalArgumentException error) {
            android.util.Log.w("SquatRiseAlarm", "Could not restore the previous alarm volume", error);
        }
    }

    private void releasePlayback() {
        handler.removeCallbacks(volumeGuard);
        stopAlarmVibration();
        if (mediaPlayer != null) {
            try { if (mediaPlayer.isPlaying()) mediaPlayer.stop(); } catch (IllegalStateException ignored) {}
            mediaPlayer.release(); mediaPlayer = null;
        }
        if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest); audioFocusRequest = null;
        } else if (audioManager != null) audioManager.abandonAudioFocus(null);
        if (wakeLock != null && wakeLock.isHeld()) { wakeLock.release(); wakeLock = null; }
        restoreAlarmVolume();
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_WORKOUT_ACTIVE, false)) setRinging(true);
        super.onTaskRemoved(rootIntent);
    }

    @Override public void onDestroy() { handler.removeCallbacks(watchdog); releasePlayback(); super.onDestroy(); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
