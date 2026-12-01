import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

export const ALARM_CHANNEL_ID = "squat-rise-alarms-v1";

export function getAlarmNotificationId(alarmId, weekday) {
  const value = `${alarmId}:${weekday}`;
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash & 0x7fffffff) || 1;
}

function parseAlarmTime(time) {
  const match = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;

  let hour = Number(match[1]) % 12;
  if (match[3].toUpperCase() === "PM") hour += 12;

  return { hour, minute: Number(match[2]) };
}

export function getAlarmNotifications(alarms) {
  return alarms.flatMap((alarm) => {
    if (!alarm.isOn || !Array.isArray(alarm.frequency)) return [];

    const time = parseAlarmTime(alarm.time);
    if (!time) return [];

    return alarm.frequency.flatMap((isActive, dayIndex) => {
      if (!isActive) return [];

      const weekday = dayIndex + 1;
      return [
        {
          id: getAlarmNotificationId(alarm.id, weekday),
          title: alarm.title,
          body: `Time to squat and rise. Complete ${alarm.reps} reps.`,
          channelId: ALARM_CHANNEL_ID,
          autoCancel: false,
          schedule: {
            on: { weekday, hour: time.hour, minute: time.minute, second: 0 },
            allowWhileIdle: true,
          },
          extra: {
            alarmId: String(alarm.id),
            alarmTime: alarm.time,
            reps: Number(alarm.reps),
          },
        },
      ];
    });
  });
}

export async function requestAlarmPermissions() {
  if (!Capacitor.isNativePlatform()) return true;

  let permission = await LocalNotifications.checkPermissions();
  if (permission.display !== "granted") {
    permission = await LocalNotifications.requestPermissions();
  }

  if (permission.display !== "granted") return false;

  if (Capacitor.getPlatform() === "android") {
    const exactPermission =
      await LocalNotifications.checkExactNotificationSetting();
    if (exactPermission.exact_alarm !== "granted") {
      const requested = await LocalNotifications.changeExactNotificationSetting();
      return requested.exact_alarm === "granted";
    }
  }

  return true;
}

export async function scheduleNativeAlarms(alarms, previousIds = []) {
  const notifications = getAlarmNotifications(alarms);
  const nextIds = notifications.map(({ id }) => id);
  const idsToCancel = [...new Set([...previousIds, ...nextIds])];

  if (idsToCancel.length) {
    await LocalNotifications.cancel({
      notifications: idsToCancel.map((id) => ({ id })),
    });
  }

  if (Capacitor.getPlatform() === "android" && notifications.length) {
    await LocalNotifications.createChannel({
      id: ALARM_CHANNEL_ID,
      name: "Squat & Rise alarms",
      description: "Scheduled workout alarms",
      sound: "sunlight.mp3",
      importance: 5,
      vibration: true,
    });
  }

  if (notifications.length) {
    await LocalNotifications.schedule({ notifications });
  }

  return nextIds;
}

export function getAlarmTimeForDate(alarm, date) {
  const time = parseAlarmTime(alarm.time);
  if (!time) return null;

  const [year, month, day] = [
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ];
  return new Date(year, month, day, time.hour, time.minute, 0, 0);
}
