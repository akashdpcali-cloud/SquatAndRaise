import { useState } from "react";
import "./AlarmRinging.css";

function AlarmRinging({ alarm, onStart }) {
  const [slideValue, setSlideValue] = useState(0);

  const handleSlide = (event) => {
    const value = Number(event.target.value);
    setSlideValue(value);

    if (value >= 90) {
      setSlideValue(0);
      onStart();
    }
  };

  return (
    <div className="alarm-ringing" role="dialog" aria-modal="true" aria-labelledby="alarm-ringing-title">
      <div className="alarm-ringing-card">
        <div className="alarm-ringing-eyebrow">Alarm</div>
        <h1 id="alarm-ringing-title">{alarm.title}</h1>
        <div className="alarm-ringing-time">{alarm.time}</div>
        <div className="alarm-ringing-target">
          <span>Squats to complete</span>
          <strong>{alarm.reps}</strong>
        </div>

        <div className="alarm-ringing-slide-label">Slide to squat and rise</div>
        <div className="alarm-ringing-slide-track">
          <span aria-hidden="true" style={{ opacity: slideValue === 0 ? 1 : 0 }}>›</span>
          <input
            aria-label="Slide to start your squat and rise workout"
            type="range"
            min="0"
            max="100"
            value={slideValue}
            onChange={handleSlide}
          />
          <div className="alarm-ringing-slide-text" aria-hidden="true">
            Slide to squat and rise
          </div>
        </div>
      </div>
    </div>
  );
}

export default AlarmRinging;
