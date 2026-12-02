import { FaPlus } from "react-icons/fa";
import "./AlarmList.css";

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

function AlarmList({ alarms, onEdit, onToggle, onAdd }) {
  if (alarms.length === 0) {
    return (
      <div className="squat-rise-empty-alarms">
        <button className="squat-rise-empty-alarms-create" onClick={onAdd} aria-label="Create alarm">
          <FaPlus aria-hidden="true" />
        </button>
        <strong>No alarms yet</strong>
        <span>Create an alarm to build your routine.</span>
      </div>
    );
  }

  return (
    <div className="squat-rise-alarm-list">
      {alarms.map((alarm) => (
        <div
          className={`squat-rise-alarm-card ${!alarm.isOn ? "disabled" : ""}`}
          key={alarm.id}
          onClick={() => onEdit(alarm)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onEdit(alarm);
            }
          }}
        >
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
              onClick={(e) => {
                e.stopPropagation();
                onToggle(alarm.id);
              }}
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
