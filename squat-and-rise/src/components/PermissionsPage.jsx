import { useCallback, useEffect, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import {
  FaArrowLeft,
  FaBatteryHalf,
  FaBell,
  FaCamera,
  FaClock,
  FaExpand,
  FaRocket,
} from "react-icons/fa";
import NativeAlarm from "../nativeAlarm";
import "./PermissionsPage.css";

const permissionCards = [
  {
    id: "notifications",
    title: "Notifications",
    description: "Shows alarm alerts on your screen and lock screen.",
    icon: FaBell,
  },
  {
    id: "exactAlarms",
    title: "Alarms & reminders",
    description: "Lets alarms start at the scheduled time, even when the app is closed.",
    icon: FaClock,
  },
  {
    id: "fullScreen",
    title: "Full-screen alarm alerts",
    description: "Allows an alarm screen to appear over the lock screen.",
    icon: FaExpand,
  },
  {
    id: "battery",
    title: "Background battery access",
    description: "Helps the alarm service keep running while the app is in the background.",
    icon: FaBatteryHalf,
  },
  {
    id: "autostart",
    title: "Background autostart",
    description: "Allows Redmi and Xiaomi phones to restart alarm services automatically.",
    icon: FaRocket,
    xiaomiOnly: true,
  },
  {
    id: "camera",
    title: "Camera",
    description: "Uses the front camera to detect and count your squats.",
    icon: FaCamera,
  },
];

function PermissionsPage({ onBack }) {
  const [statuses, setStatuses] = useState(null);
  const [error, setError] = useState("");

  const refreshStatuses = useCallback(async () => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
      setError("Permission management is available in the Android app.");
      return;
    }
    try {
      const currentStatuses = await NativeAlarm.getPermissionStatuses();
      setStatuses(currentStatuses);
      setError("");
    } catch (loadError) {
      console.error("Could not load permission status:", loadError);
      setError("Permission status could not be loaded. Try again.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    let stateListener;
    Promise.resolve().then(() => {
      if (active) refreshStatuses();
    });
    CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (active && isActive) refreshStatuses();
    }).then((listener) => {
      if (active) stateListener = listener;
      else listener.remove();
    });
    return () => {
      active = false;
      stateListener?.remove();
    };
  }, [refreshStatuses]);

  const handlePermissionClick = async (permission) => {
    try {
      const result = await NativeAlarm.openPermissionSettings({ permission });
      if (permission === "autostart" && result.returnedFromAutoStartSettings) {
        const enabled = window.confirm(
          "Did you enable Background autostart for Squat & Rise? Choose No if you want to be asked again.",
        );
        await NativeAlarm.confirmXiaomiAutoStart({ enabled });
      }
      await refreshStatuses();
    } catch (actionError) {
      console.error(`Could not open ${permission} settings:`, actionError);
      setError("Could not open settings. Try again.");
    }
  };

  const cards = permissionCards.filter((permission) =>
    !permission.xiaomiOnly || statuses?.isXiaomi,
  );

  return (
    <section className="permissions-page">
      <header className="permissions-header">
        <button className="permissions-back" onClick={onBack} aria-label="Back">
          <FaArrowLeft />
        </button>
        <h1>App permissions</h1>
        <span className="permissions-header-spacer" aria-hidden="true" />
      </header>

      <main className="permissions-list" aria-label="App permissions">
        {error && <div className="permissions-error" role="status">{error}</div>}
        {error && Capacitor.getPlatform() === "android" && (
          <button className="permissions-retry" onClick={refreshStatuses}>Refresh permissions</button>
        )}
        {!statuses && !error && <div className="permissions-loading">Loading permissions...</div>}
        {statuses && cards.map((permission) => {
          const Icon = permission.icon;
          const allowed = Boolean(statuses[permission.id]);
          return (
            <button
              key={permission.id}
              className="permission-card"
              onClick={() => handlePermissionClick(permission.id)}
              aria-label={`${permission.title}, ${allowed ? "allowed" : "not allowed"}. Open settings`}
            >
              <span className="permission-card-icon" aria-hidden="true"><Icon /></span>
              <span className="permission-card-copy">
                <span className="permission-card-title">{permission.title}</span>
                <span className="permission-card-description">{permission.description}</span>
              </span>
              <span className={`permission-card-status ${allowed ? "allowed" : "not-allowed"}`}>
                {allowed ? "Allowed" : "Not allowed"}
              </span>
            </button>
          );
        })}
      </main>
    </section>
  );
}

export default PermissionsPage;
