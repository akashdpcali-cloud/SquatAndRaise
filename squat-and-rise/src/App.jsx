// function App() {
//   return <CameraCounter />;
// }

// export default App;

import { useState, useEffect, useCallback } from "react";
import { Preferences } from "@capacitor/preferences";
import Header from "./components/Header";
import AlarmList from "./components/AlarmList";
import CreateAlarm from "./components/CreateAlarm";
import CameraCounter from "./components/CameraCounter";

function App() {
  const [alarms, setAlarms] = useState([]);
  const [storageReady, setStorageReady] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(false);

  const [currentPage, setCurrentPage] = useState("home");
  const [showCamera, setShowCamera] = useState(true);

  const [editingAlarm, setEditingAlarm] = useState(null);

  const handleCameraComplete = useCallback(() => {
    setShowCamera(false);
  }, []);

  // Open create alarm page
  const handleCreate = () => {
    setEditingAlarm(null);
    setCurrentPage("create");
  };

  // Open existing alarm for editing
  const handleEdit = (alarm) => {
    setEditingAlarm(alarm);
    setCurrentPage("create");
  };

  // Save new alarm or update existing alarm
  const handleSave = (alarmData) => {
    if (editingAlarm) {
      setAlarms((prev) =>
        prev.map((alarm) => (alarm.id === editingAlarm.id ? alarmData : alarm)),
      );
    } else {
      setAlarms((prev) => [
        ...prev,
        {
          ...alarmData,
          id: Date.now(),
          isOn: true,
        },
      ]);
    }

    setCurrentPage("home");
    setEditingAlarm(null);
  };

  // Delete alarm
  const handleDelete = (id) => {
    setAlarms((prev) => prev.filter((alarm) => alarm.id !== id));

    setCurrentPage("home");
    setEditingAlarm(null);
  };

  // Toggle alarm
  const handleToggle = (id) => {
    setAlarms((prev) =>
      prev.map((alarm) =>
        alarm.id === id ? { ...alarm, isOn: !alarm.isOn } : alarm,
      ),
    );
  };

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

    const saveAlarms = async () => {
      try {
        await Preferences.set({
          key: "alarms",
          value: JSON.stringify(alarms),
        });
      } catch (error) {
        console.error("Failed to save alarms:", error);
      }
    };

    saveAlarms();
  }, [alarms, storageReady, storageAvailable]);

  // Keep edits from racing the initial read and overwriting saved alarms.
  if (!storageReady) return null;

  if (showCamera) {
    return <CameraCounter onComplete={handleCameraComplete} />;
  }

  return (
    <div className="app">
      {currentPage === "home" ? (
        <>
          <Header onAdd={handleCreate} />

          <main>
            <AlarmList
              alarms={alarms}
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
  );
}

export default App;
