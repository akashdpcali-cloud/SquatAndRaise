import { useState } from "react";
import "./AlarmList.css";

const alarmCardData = [
  {
    id: 1,
    title: "Workout",
    time: "HH:MM",
    reps: 15,
    frequency: [true, true, true, true, true, true, true],
    isOn: true,
  },
  {
    id: 2,
    title: "Home work",
    time: "HH:MM",
    reps: 20,
    frequency: [false, true, true, true, false, false, false],
    isOn: true,
  },
];

// Sunday is index 0, Saturday is index 6
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function getFrequencyText(frequency) {
  const activeDays = frequency
    .map((active, index) => (active ? days[index] : null))
    .filter(Boolean);

  const count = activeDays.length;

  if (count === 0) return "Never";

  if (count === 1) return activeDays[0];

  if (count === 2 && frequency[0] && frequency[6]) {
    return "Weekends";
  }

  if (count === 5 && !frequency[0] && !frequency[6]) {
    return "Weekdays";
  }

  if (count === 7) return "Everyday";

  if (count === 2) return "Twice";

  return `${count} days`;
}
function AlarmList() {
  const [alarms, setAlarms] = useState(alarmCardData);

  const toggleAlarm = (id) => {
    setAlarms((prevAlarms) =>
      prevAlarms.map((alarm) =>
        alarm.id === id ? { ...alarm, isOn: !alarm.isOn } : alarm,
      ),
    );
  };

  return (
    <div className="squat-rise-alarm-list">
      {alarms.map((alarm) => (
        <div className="squat-rise-alarm-card" key={alarm.id}>
          <div className="squat-rise-alarm-card-left-part">
            <div className="squat-rise-alarm-card-title">{alarm.title}</div>

            <div className="squat-rise-alarm-card-time">{alarm.time}</div>

            <div className="squat-rise-alarm-card-squat">
              Squats: {alarm.reps} reps
            </div>
          </div>

          <div className="squat-rise-alarm-card-right-part">
            <button
              className={`squat-rise-alarm-card-toggle ${alarm.isOn ? "active" : ""}`}
              onClick={() => toggleAlarm(alarm.id)}
              aria-label={`Turn ${alarm.title} alarm ${alarm.isOn ? "off" : "on"}`}
              aria-pressed={alarm.isOn}
            >
              <span></span>
            </button>

            <div className="squat-rise-alarm-card-alarm-frequency">
              {getFrequencyText(alarm.frequency)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default AlarmList;
