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
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;

import org.json.JSONException;
import org.json.JSONObject;

public class AlarmRingingService extends Service {
    static final String ACTION_START = "com.akashdp.squatrise.ACTION_START_RINGING";
    static final String ACTION_STOP = "com.akashdp.squatrise.ACTION_STOP_RINGING";
    static final String CHANNEL_ID = "squat-rise-ringing-service-v1";
    private static final String PREFS = "squatRiseNativeAlarms";
    private static final String KEY_ACTIVE_ALARM = "activeAlarm";
    private static final int NOTIFICATION_ID = 746201;

    private MediaPlayer mediaPlayer;
    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private String activeAlarmId;

    @Override
    public void onCreate() {
        super.onCreate();
        createSilentChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopRinging(intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID));
            return START_NOT_STICKY;
        }

        String alarmJson = intent == null
            ? getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_ACTIVE_ALARM, null)
            : intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_JSON);
        if (alarmJson == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        try {
            JSONObject alarm = new JSONObject(alarmJson);
            activeAlarmId = String.valueOf(alarm.opt("id"));
            getSharedPreferences(PREFS, MODE_PRIVATE)
                .edit()
                .putString(KEY_ACTIVE_ALARM, alarm.toString())
                .apply();

            Notification notification = buildNotification(alarm);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            startAlarmPlayback();
        } catch (JSONException error) {
            error.printStackTrace();
            stopSelf();
        }

        return START_STICKY;
    }

    static JSONObject getActiveAlarm(Context context) {
        String alarmJson = context.getSharedPreferences(PREFS, MODE_PRIVATE)
            .getString(KEY_ACTIVE_ALARM, null);
        if (alarmJson == null) return null;
        try {
            return new JSONObject(alarmJson);
        } catch (JSONException error) {
            return null;
        }
    }

    private Notification buildNotification(JSONObject alarm) {
        String alarmId = String.valueOf(alarm.opt("id"));
        Intent openApp = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(AlarmScheduler.EXTRA_ALARM_ID, alarmId);
        PendingIntent fullScreenIntent = PendingIntent.getActivity(
            this,
            AlarmScheduler.notificationId(alarmId) + 2,
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(alarm.optString("title", "Squat & Rise"))
            .setContentText("Complete " + alarm.optInt("reps", 5) + " reps to dismiss")
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setOngoing(true)
            .setAutoCancel(false)
            .setSilent(true)
            .setContentIntent(fullScreenIntent)
            .setFullScreenIntent(fullScreenIntent, true)
            .build();
    }

    private void createSilentChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Ringing workout alarm",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Persistent alarm while the workout is waiting to start");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.setSound(null, null);
        manager.createNotificationChannel(channel);
    }

    private void startAlarmPlayback() {
        releasePlayback();
        PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (powerManager != null) {
            wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SquatRise:AlarmAudio");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire();
        }

        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        requestAlarmAudioFocus(attributes);

        try (AssetFileDescriptor sound = getResources().openRawResourceFd(R.raw.sunlight)) {
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setAudioAttributes(attributes);
            mediaPlayer.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            mediaPlayer.setDataSource(sound.getFileDescriptor(), sound.getStartOffset(), sound.getLength());
            mediaPlayer.setLooping(true);
            mediaPlayer.setOnPreparedListener(MediaPlayer::start);
            mediaPlayer.prepareAsync();
        } catch (Exception error) {
            error.printStackTrace();
            releasePlayback();
        }
    }

    private void requestAlarmAudioFocus(AudioAttributes attributes) {
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (audioManager == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attributes)
                .setAcceptsDelayedFocusGain(true)
                .setOnAudioFocusChangeListener(focusChange -> {})
                .build();
            audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN);
        }
    }

    private void stopRinging(String requestedAlarmId) {
        if (requestedAlarmId != null && activeAlarmId != null && !requestedAlarmId.equals(activeAlarmId)) {
            return;
        }
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_ACTIVE_ALARM).apply();
        stopForeground(STOP_FOREGROUND_REMOVE);
        releasePlayback();
        stopSelf();
    }

    private void releasePlayback() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (IllegalStateException ignored) {}
            mediaPlayer.release();
            mediaPlayer = null;
        }
        if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest);
            audioFocusRequest = null;
        } else if (audioManager != null) {
            audioManager.abandonAudioFocus(null);
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
            wakeLock = null;
        }
    }

    @Override
    public void onDestroy() {
        releasePlayback();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
