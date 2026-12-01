package com.akashdp.squatrise;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String ALARM_CHANNEL_ID = "squat-rise-alarms-alarm-volume-v2";

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createAlarmNotificationChannel();
    }

    private void createAlarmNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

        NotificationManager manager =
            (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel channel = new NotificationChannel(
            ALARM_CHANNEL_ID,
            "Squat & Rise alarms",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Scheduled workout alarms");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.enableVibration(true);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setUsage(AudioAttributes.USAGE_ALARM)
            .build();
        Uri soundUri = Uri.parse(
            "android.resource://" + getPackageName() + "/" + R.raw.sunlight
        );
        channel.setSound(soundUri, audioAttributes);
        manager.createNotificationChannel(channel);
    }
}
