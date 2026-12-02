import { useState, useEffect, useRef } from "react";
import { FaXmark, FaCheck, FaTrash } from "react-icons/fa6";
import "./CreateAlarm.css";

const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// Generate time options
const hours = Array.from({ length: 12 }, (_, i) =>
  String(i + 1).padStart(2, "0"),
);

const minutes = Array.from({ length: 60 }, (_, i) =>
  String(i).padStart(2, "0"),
);

// Parse time string
function parseTime(time) {
  const match = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);

  if (!match) {
    return {
      hour: "08",
      minute: "00",
      period: "AM",
    };
  }

  return {
    hour: match[1].padStart(2, "0"),
    minute: match[2],
    period: match[3].toUpperCase(),
  };
}

// Frequency display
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

// Reusable scrollable number selector
function WheelColumn({ options, value, onChange }) {
  const containerRef = useRef(null);
  const itemHeight = 44;

  useEffect(() => {
    const index = options.indexOf(value);

    if (containerRef.current && index !== -1) {
      containerRef.current.scrollTop = index * itemHeight;
    }
  }, [options, value]);

  const handleScroll = () => {
    const container = containerRef.current;

    if (!container) return;

    const index = Math.round(container.scrollTop / itemHeight);

    const selectedValue = options[index];

    if (selectedValue && selectedValue !== value) {
      onChange(selectedValue);
    }
  };

  return (
    <div className="squat-rise-time-wheel">
      <div
        className="squat-rise-time-wheel-scroll"
        ref={containerRef}
        onScroll={handleScroll}
      >
        {options.map((option) => (
          <div
            className={`squat-rise-time-wheel-item ${
              value === option ? "selected" : ""
            }`}
            key={option}
            onClick={() => {
              const index = options.indexOf(option);

              containerRef.current.scrollTo({
                top: index * itemHeight,
                behavior: "smooth",
              });

              onChange(option);
            }}
          >
            {option}
          </div>
        ))}
      </div>
    </div>
  );
}

function CreateAlarm({ alarm, onClose, onSave, onDelete }) {
  const [hour, setHour] = useState("08");
  const [minute, setMinute] = useState("00");
  const [period, setPeriod] = useState("AM");

  const [frequency, setFrequency] = useState([
    true,
    true,
    true,
    true,
    true,
    true,
    true,
  ]);

  const [title, setTitle] = useState("");
  const [reps, setReps] = useState(15);

  const [error, setError] = useState("");

  const isEditing = Boolean(alarm);

  // Populate fields when editing an existing alarm
  useEffect(() => {
    if (alarm) {
      const parsedTime = parseTime(alarm.time);

      setHour(parsedTime.hour);
      setMinute(parsedTime.minute);
      setPeriod(parsedTime.period);

      setTitle(alarm.title);
      setReps(alarm.reps);
      setFrequency([...alarm.frequency]);
    } else {
      setHour("08");
      setMinute("00");
      setPeriod("AM");

      setTitle("");
      setReps(15);

      setFrequency([true, true, true, true, true, true, true]);
    }

    setError("");
  }, [alarm]);

  // Toggle individual days
  const toggleFrequency = (index) => {
    setFrequency((prev) => prev.map((day, i) => (i === index ? !day : day)));
  };

  // Save alarm
  const handleSave = () => {
    if (!reps || Number(reps) < 5) {
      setError("Squats should be at least 5.");
      return;
    }

    if (!title.trim()) {
      setError("Please enter an alarm title.");
      return;
    }

    const alarmData = {
      id: alarm?.id,
      title: title.trim(),
      time: `${Number(hour)}:${minute} ${period}`,
      reps: Number(reps),
      frequency: frequency,
      isOn: alarm ? alarm.isOn : true,
    };

    onSave(alarmData);
  };

  return (
    <div className="squat-rise-create-alarm">
      {/* Header */}

      <div className="squat-rise-create-alarm-header">
        <button
          className="squat-rise-create-alarm-close"
          onClick={onClose}
          aria-label="Close"
        >
          <FaXmark />
        </button>

        <div className="squat-rise-create-alarm-header-title">
          {isEditing ? "Edit Alarm" : "Alarm"}
        </div>

        <button
          className="squat-rise-create-alarm-create"
          onClick={handleSave}
          aria-label="Save alarm"
        >
          <FaCheck />
        </button>
      </div>

      {/* Time Selector */}

      <div className="squat-rise-create-alarm-time-canvas">
        <WheelColumn options={hours} value={hour} onChange={setHour} />

        <div className="squat-rise-time-separator">:</div>

        <WheelColumn options={minutes} value={minute} onChange={setMinute} />

        <WheelColumn
          options={["AM", "PM"]}
          value={period}
          onChange={setPeriod}
        />
      </div>

      {/* Frequency */}

      <div className="squat-rise-create-alarm-frequency-section">
        <div className="squat-rise-create-alarm-frequency-name">
          {getFrequencyText(frequency)}
        </div>

        <div className="squat-rise-create-alarm-toggle-section">
          {days.map((day, index) => (
            <button
              key={day}
              className={`squat-rise-create-alarm-day-toggle ${
                frequency[index] ? "active" : ""
              }`}
              onClick={() => toggleFrequency(index)}
              aria-label={day}
              aria-pressed={frequency[index]}
              title={day}
            >
              {frequency[index] ? <FaCheck size={15} /> : day[0]}
            </button>
          ))}
        </div>
      </div>

      {/* Alarm Title */}

      <div className="squat-rise-create-alarm-field">
        <label htmlFor="alarm-title">Title</label>

        <input
          id="alarm-title"
          className="squat-rise-create-alarm-title-input"
          type="text"
          placeholder="Enter title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={30}
        />
      </div>

      {/* Squat Count */}

      <div className="squat-rise-create-alarm-field">
        <label htmlFor="alarm-squats">Squats</label>

        <input
          id="alarm-squats"
          type="number"
          className="squat-rise-create-alarm-squat-input"
          value={reps}
          min="5"
          onChange={(e) => {
            setReps(e.target.value);
            setError("");
          }}
        />
      </div>

      {/* Error */}

      {error && <div className="squat-rise-create-alarm-error">{error}</div>}

      {/* Delete Button */}

      {isEditing && (
        <button
          className="squat-rise-create-alarm-delete-button"
          onClick={() => onDelete(alarm.id)}
        >
          <FaTrash size={18} />
          Delete Alarm
        </button>
      )}
    </div>
  );
}

export default CreateAlarm;
