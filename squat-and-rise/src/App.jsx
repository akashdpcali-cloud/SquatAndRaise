import { useCallback, useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Preferences } from "@capacitor/preferences";
import { FaShieldAlt } from "react-icons/fa";
import NativeAlarm from "./nativeAlarm";
import "./App.css";
import Header from "./components/Header";
import AlarmList from "./components/AlarmList";
import AlarmRinging from "./components/AlarmRinging";
import CreateAlarm from "./components/CreateAlarm";
import CameraCounter from "./components/CameraCounter";
import PermissionsPage from "./components/PermissionsPage";
import {
  getAlarmTimeForDate,
  requestAlarmPermissions,
  scheduleNativeAlarms,
} from "./alarmNotifications";

async function requestBackgroundAccessOnce() {
  const backgroundSetup = await NativeAlarm.requestAlarmBackgroundAccess();
  if (!backgroundSetup.requiresAutoStartConfirmation) return backgroundSetup;

  const enabled = window.confirm(
    "Did you enable Background autostart for Squat & Rise? Choose No if you want to be asked again next time.",
  );
  const savedSetup = await NativeAlarm.confirmXiaomiAutoStart({ enabled });
  return { ...backgroundSetup, ...savedSetup };
}

function App() {
  const [alarms, setAlarms] = useState([]);
  const [storageReady, setStorageReady] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(false);
  const [currentPage, setCurrentPage] = useState("home");
  const [editingAlarm, setEditingAlarm] = useState(null);
  const [activeAlarm, setActiveAlarm] = useState(null);
  const [workoutAlarm, setWorkoutAlarm] = useState(null);
  const [alarmNotice, setAlarmNotice] = useState("");
  const [timerResetKey, setTimerResetKey] = useState(0);

  const alarmsRef = useRef(alarms);
  const activeAlarmRef = useRef(activeAlarm);
  const workoutAlarmRef = useRef(workoutAlarm);
  const currentPageRef = useRef(currentPage);
  const storageReadyRef = useRef(storageReady);
  const scheduledIdsRef = useRef([]);
  const triggeredWebAlarmsRef = useRef(new Set());
  const alarmAudioRef = useRef(null);
  const activeNotificationIdRef = useRef(null);
  const startupPermissionCheckRef = useRef(false);
  alarmsRef.current = alarms;
  activeAlarmRef.current = activeAlarm;
  workoutAlarmRef.current = workoutAlarm;
  currentPageRef.current = currentPage;
  storageReadyRef.current = storageReady;

  const startRinging = useCallback((alarm, notificationId = null) => {
    if (activeAlarmRef.current) return;
    activeAlarmRef.current = alarm;
    activeNotificationIdRef.current = notificationId;
    setActiveAlarm(alarm);
  }, []);

  const handleNotification = useCallback((notification) => {
    const extra = notification.extra ?? {};
    const alarm = alarmsRef.current.find(
      (item) => String(item.id) === String(extra.alarmId),
    );
    if ((!alarm && storageReadyRef.current) || (alarm && !alarm.isOn)) {
      if (notification.id) {
        LocalNotifications.removeDeliveredNotifications({
          notifications: [{ id: notification.id }],
        }).catch((error) => console.warn("Could not clear the notification:", error));
      }
      return;
    }

    startRinging(
      alarm ?? {
        id: extra.alarmId,
        title: notification.title ?? "Squat & Rise",
        time: extra.alarmTime ?? "",
        reps: Number(extra.reps) || 5,
        isOn: true,
      },
      notification.id ?? null,
    );
  }, [startRinging]);

  const handleNotificationAction = useCallback((action) => {
    handleNotification(action.notification);
  }, [handleNotification]);

  const handleCreate = () => {
    setEditingAlarm(null);
    setCurrentPage("create");
  };

  const handleEdit = (alarm) => {
    setEditingAlarm(alarm);
    setCurrentPage("create");
  };

  const handleSave = async (alarmData) => {
    startupPermissionCheckRef.current = true;
    try {
      const hasAlarmPermissions = await requestAlarmPermissions();
      const backgroundSetup = Capacitor.getPlatform() === "android"
        ? await requestBackgroundAccessOnce()
        : null;
      setAlarmNotice(
        !hasAlarmPermissions
          ? "Allow notifications and scheduled alarms in device settings so alarms can ring on time."
          : backgroundSetup?.isXiaomi && !backgroundSetup?.backgroundAccessGranted
            ? "Redmi setup: enable Background autostart for Squat & Rise, allow lock-screen alerts, and set Battery saver to No restrictions."
            : "",
      );
    } catch (error) {
      console.error("Could not request alarm permissions:", error);
      setAlarmNotice("Allow notifications in Android settings to receive alarms.");
    }

    if (editingAlarm) {
      setAlarms((previous) =>
        previous.map((alarm) =>
          alarm.id === editingAlarm.id
            ? { ...alarmData, id: editingAlarm.id }
            : alarm,
        ),
      );
    } else {
      setAlarms((previous) => [
        ...previous,
        { ...alarmData, id: Date.now(), isOn: true },
      ]);
    }

    setCurrentPage("home");
    setEditingAlarm(null);
  };

  const handleDelete = (id) => {
    setAlarms((previous) => previous.filter((alarm) => alarm.id !== id));
    setCurrentPage("home");
    setEditingAlarm(null);
  };

  const handleToggle = async (id) => {
    const alarm = alarmsRef.current.find((item) => item.id === id);
    if (alarm && !alarm.isOn) {
      startupPermissionCheckRef.current = true;
      try {
        const hasAlarmPermissions = await requestAlarmPermissions();
        const backgroundSetup = Capacitor.getPlatform() === "android"
          ? await requestBackgroundAccessOnce()
          : null;
        setAlarmNotice(
          !hasAlarmPermissions
            ? "Allow notifications and scheduled alarms in device settings so alarms can ring on time."
          : backgroundSetup?.isXiaomi && !backgroundSetup?.backgroundAccessGranted
              ? "Redmi setup: enable Background autostart for Squat & Rise, allow lock-screen alerts, and set Battery saver to No restrictions."
              : "",
        );
      } catch (error) {
        console.error("Could not request alarm permissions:", error);
        setAlarmNotice("Allow notifications in device settings to receive alarms.");
      }
    }

    setAlarms((previous) =>
      previous.map((alarm) =>
        alarm.id === id ? { ...alarm, isOn: !alarm.isOn } : alarm,
      ),
    );
  };

  const handleStartWorkout = useCallback(() => {
    const alarm = activeAlarmRef.current;
    if (Capacitor.getPlatform() === "android" && alarm) {
      NativeAlarm.beginWorkout({ alarm }).catch((error) =>
        console.error("Could not start native workout monitoring:", error),
      );
    }
    alarmAudioRef.current?.pause();
    if (alarmAudioRef.current) alarmAudioRef.current.currentTime = 0;
    if (activeNotificationIdRef.current !== null) {
      LocalNotifications.removeDeliveredNotifications({
        notifications: [{ id: activeNotificationIdRef.current }],
      }).catch((error) => console.warn("Could not stop the alarm notification:", error));
    }
    activeNotificationIdRef.current = null;
    activeAlarmRef.current = null;
    workoutAlarmRef.current = alarm;
    currentPageRef.current = "camera";
    setActiveAlarm(null);
    setWorkoutAlarm(alarm);
    setTimerResetKey((key) => key + 1);
    setCurrentPage("camera");
  }, []);

  const handleInactivityTimeout = useCallback(() => {
    const alarm = workoutAlarmRef.current;
    if (!alarm || activeAlarmRef.current) return;

    activeAlarmRef.current = alarm;
    activeNotificationIdRef.current = null;
    setActiveAlarm(alarm);
    if (Capacitor.getPlatform() === "android") {
      NativeAlarm.ringForWorkout().catch((error) =>
        console.error("Could not restart the native alarm:", error),
      );
    }
  }, []);

  const handleCameraComplete = useCallback(() => {
    const alarm = workoutAlarmRef.current;
    if (Capacitor.getPlatform() === "android" && alarm) {
      NativeAlarm.finishWorkout({ alarmId: String(alarm.id) }).catch((error) =>
        console.error("Could not finish native workout monitoring:", error),
      );
    }
    workoutAlarmRef.current = null;
    currentPageRef.current = "home";
    setWorkoutAlarm(null);
    setCurrentPage("home");
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadAlarms = async () => {
      try {
        const { value } = await Preferences.get({ key: "alarms" });
        if (value !== null && isMounted) {
          const savedAlarms = JSON.parse(value);
          if (Array.isArray(savedAlarms)) setAlarms(savedAlarms);
        }
        if (isMounted) setStorageAvailable(true);
      } catch (error) {
        console.error("Failed to load alarms:", error);
      } finally {
        if (isMounted) setStorageReady(true);
      }
    };

    loadAlarms();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!storageReady || !storageAvailable) return;

    Preferences.set({ key: "alarms", value: JSON.stringify(alarms) }).catch(
      (error) => console.error("Failed to save alarms:", error),
    );
  }, [alarms, storageReady, storageAvailable]);

  useEffect(() => {
    if (!storageReady) return;
    let isActive = true;

    const syncSchedules = async () => {
      try {
        if (Capacitor.getPlatform() === "android") {
          const { notifications } = await LocalNotifications.getPending();
          const oldAlarmNotifications = notifications.filter((item) => item.extra?.alarmId);
          if (oldAlarmNotifications.length) {
            await LocalNotifications.cancel({
              notifications: oldAlarmNotifications.map(({ id }) => ({ id })),
            });
          }
          const { exactAlarmAllowed } = await NativeAlarm.replaceAlarms({ alarms });
          if (!exactAlarmAllowed && isActive && alarms.some((alarm) => alarm.isOn)) {
            setAlarmNotice("Allow exact alarms in Android settings so alarms ring at the scheduled time.");
          }
        } else {
          const ids = await scheduleNativeAlarms(alarms, scheduledIdsRef.current);
          if (isActive) scheduledIdsRef.current = ids;
        }
      } catch (error) {
        console.error("Failed to schedule alarms:", error);
        if (isActive) setAlarmNotice("Alarms could not be scheduled on this device.");
      }
    };

    if (Capacitor.isNativePlatform()) syncSchedules();

    return () => {
      isActive = false;
    };
  }, [alarms, storageReady]);

  useEffect(() => {
    if (
      !storageReady ||
      !Capacitor.isNativePlatform() ||
      startupPermissionCheckRef.current ||
      !alarms.some((alarm) => alarm.isOn)
    ) {
      return;
    }

    startupPermissionCheckRef.current = true;
    requestAlarmPermissions()
      .then(async (hasAlarmPermissions) => {
        if (Capacitor.getPlatform() === "android") {
          const backgroundSetup = await requestBackgroundAccessOnce();
          if (backgroundSetup.isXiaomi && !backgroundSetup.backgroundAccessGranted) {
            setAlarmNotice("Redmi setup: enable Background autostart for Squat & Rise, allow lock-screen alerts, and set Battery saver to No restrictions.");
          } else if (!hasAlarmPermissions) {
            setAlarmNotice("Allow notifications and scheduled alarms in device settings so alarms can ring on time.");
          }
          return;
        }
        if (!hasAlarmPermissions) {
          setAlarmNotice(
            "Allow notifications and scheduled alarms in device settings so alarms can ring on time.",
          );
        }
      })
      .catch((error) => {
        console.error("Could not check alarm permissions:", error);
        setAlarmNotice("Allow notifications in device settings to receive alarms.");
      });
  }, [alarms, storageReady]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let receivedHandle;
    let actionHandle;
    let appStateHandle;
    let isActive = true;

    LocalNotifications.addListener("localNotificationReceived", handleNotification)
      .then((handle) => {
        if (isActive) receivedHandle = handle;
        else handle.remove();
      })
      .catch((error) => console.error("Alarm listener could not start:", error));

    LocalNotifications.addListener(
      "localNotificationActionPerformed",
      handleNotificationAction,
    )
      .then((handle) => {
        if (isActive) actionHandle = handle;
        else handle.remove();
      })
      .catch((error) => console.error("Alarm action listener could not start:", error));

    CapacitorApp.addListener("appStateChange", ({ isActive: isForeground }) => {
      if (Capacitor.getPlatform() === "android" && workoutAlarmRef.current) {
        NativeAlarm.setWorkoutAppForeground({ isForeground }).catch((error) =>
          console.error("Could not update native workout state:", error),
        );
      }
      if (!isForeground) {
        const alarm = workoutAlarmRef.current;
        if (
          Capacitor.getPlatform() === "android" &&
          currentPageRef.current === "camera" &&
          alarm &&
          !activeAlarmRef.current
        ) {
          activeAlarmRef.current = alarm;
          setActiveAlarm(alarm);
        }
        return;
      }
      if (!storageReadyRef.current) return;
      const refreshSchedules = Capacitor.getPlatform() === "android"
        ? NativeAlarm.replaceAlarms({ alarms: alarmsRef.current })
        : scheduleNativeAlarms(alarmsRef.current, scheduledIdsRef.current);
      refreshSchedules
        .then((result) => {
          if (Capacitor.getPlatform() !== "android") {
            scheduledIdsRef.current = result;
          }
        })
        .catch((error) => console.error("Could not refresh alarms:", error));
    }).then((handle) => {
      if (isActive) appStateHandle = handle;
      else handle.remove();
    });

    return () => {
      isActive = false;
      receivedHandle?.remove();
      actionHandle?.remove();
      appStateHandle?.remove();
    };
  }, [handleNotification, handleNotificationAction]);

  useEffect(() => {
    if (Capacitor.getPlatform() !== "android" || currentPage !== "camera" || !workoutAlarm || activeAlarm) return undefined;
    const heartbeat = window.setInterval(() => {
      NativeAlarm.workoutHeartbeat().catch((error) =>
        console.error("Could not update native workout heartbeat:", error),
      );
    }, 2000);
    return () => window.clearInterval(heartbeat);
  }, [activeAlarm, currentPage, workoutAlarm]);

  useEffect(() => {
    if (!storageReady || Capacitor.getPlatform() !== "android") return undefined;
    let isActive = true;
    const syncRingingAlarm = async () => {
      try {
        const { alarm } = await NativeAlarm.getRingingAlarm();
        if (!isActive || !alarm) return;
        const savedAlarm = alarmsRef.current.find(
          (item) => String(item.id) === String(alarm.id),
        );
        if (savedAlarm && !savedAlarm.isOn) return;
        startRinging(savedAlarm ?? alarm);
      } catch (error) {
        console.error("Could not check the ringing alarm:", error);
      }
    };
    syncRingingAlarm();
    const timer = window.setInterval(syncRingingAlarm, 1000);
    return () => {
      isActive = false;
      window.clearInterval(timer);
    };
  }, [startRinging, storageReady]);

  useEffect(() => {
    if (!storageReady || !Capacitor.isNativePlatform() || Capacitor.getPlatform() === "android") return;

    LocalNotifications.getDeliveredNotifications()
      .then(({ notifications }) => {
        const pendingAlarm = notifications.find(
          (notification) => notification.extra?.alarmId,
        );
        if (pendingAlarm) handleNotification(pendingAlarm);
      })
      .catch((error) => console.warn("Could not check delivered alarms:", error));
  }, [handleNotification, storageReady]);

  useEffect(() => {
    if (!storageReady || Capacitor.isNativePlatform()) return undefined;

    const checkDueAlarms = () => {
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

      for (const alarm of alarmsRef.current) {
        if (!alarm.isOn || !alarm.frequency?.[now.getDay()]) continue;
        const dueTime = getAlarmTimeForDate(alarm, now);
        if (!dueTime || dueTime.getHours() !== now.getHours() || dueTime.getMinutes() !== now.getMinutes()) continue;

        const alarmKey = `${alarm.id}:${todayKey}`;
        if (triggeredWebAlarmsRef.current.has(alarmKey)) continue;
        triggeredWebAlarmsRef.current.add(alarmKey);
        startRinging(alarm);
        break;
      }
    };

    checkDueAlarms();
    const timer = window.setInterval(checkDueAlarms, 1000);
    return () => window.clearInterval(timer);
  }, [startRinging, storageReady]);

  useEffect(() => {
    const audio = alarmAudioRef.current;
    if (!audio) return undefined;

    if (activeAlarm && !Capacitor.isNativePlatform()) {
      audio.currentTime = 0;
      audio.play().catch((error) => {
        console.warn("Alarm sound could not autoplay:", error);
      });
    } else {
      audio.pause();
      audio.currentTime = 0;
    }

    return () => audio.pause();
  }, [activeAlarm]);

  if (!storageReady) return null;

  return (
    <>
      {currentPage === "camera" ? (
        <CameraCounter
          key={`${workoutAlarm?.id ?? "manual"}:${timerResetKey}`}
          targetReps={Number(workoutAlarm?.reps) || 5}
          onComplete={handleCameraComplete}
          onInactivityTimeout={handleInactivityTimeout}
          isAlarmWorkout={Boolean(workoutAlarm)}
          timerPaused={Boolean(activeAlarm)}
          timerResetKey={timerResetKey}
        />
      ) : (
        <div className="app">
          {currentPage === "permissions" ? (
            <PermissionsPage onBack={() => setCurrentPage("home")} />
          ) : currentPage === "home" ? (
            <>
              <Header onAdd={handleCreate} />
              {alarmNotice && (
                <div className="app-alarm-notice" role="status">
                  {alarmNotice}
                </div>
              )}
              <main>
                <AlarmList
                  alarms={alarms}
                  onAdd={handleCreate}
                  onEdit={handleEdit}
                  onToggle={handleToggle}
                />
              </main>
            </>
          ) : (
            <CreateAlarm
              alarm={editingAlarm}
              onClose={() => {
                setCurrentPage("home");
                setEditingAlarm(null);
              }}
              onSave={handleSave}
              onDelete={handleDelete}
            />
          )}
        </div>
      )}

      {!activeAlarm && currentPage === "home" && (
        <button
          className="app-permissions-button"
          onClick={() => setCurrentPage("permissions")}
          aria-label="Open app permissions"
          title="App permissions"
        >
          <FaShieldAlt aria-hidden="true" />
        </button>
      )}

      <audio ref={alarmAudioRef} src="/sunlight.mp3" loop preload="auto" />
      {activeAlarm && (
        <AlarmRinging alarm={activeAlarm} onStart={handleStartWorkout} />
      )}
    </>
  );
}

export default App;
