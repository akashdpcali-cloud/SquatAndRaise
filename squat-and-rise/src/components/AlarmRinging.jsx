import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import "./AlarmRinging.css";

function AlarmRinging({ alarm, onStart }) {
  const [slideValue, setSlideValue] = useState(0);
  const handleRef = useRef(null);
  const textRef = useRef(null);
  const idleAnimationRef = useRef(null);

  useEffect(() => {
    const animation = gsap.timeline({ repeat: -1, yoyo: true });
    animation.to(handleRef.current, { x: 8, scale: 1.06, duration: 0.7, ease: "sine.inOut" }, 0);
    animation.to(textRef.current, { opacity: 0.72, duration: 0.7, ease: "sine.inOut" }, 0);
    idleAnimationRef.current = animation;
    return () => animation.kill();
  }, []);

  const handleSlide = (event) => {
    const value = Number(event.target.value);
    setSlideValue(value);
    if (value > 0) idleAnimationRef.current?.pause();
    else idleAnimationRef.current?.restart();

    if (value >= 90) {
      setSlideValue(0);
      idleAnimationRef.current?.restart();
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
          <span ref={handleRef} aria-hidden="true" style={{ opacity: slideValue === 0 ? 1 : 0 }}>›</span>
          <input
            aria-label="Slide to start your squat and rise workout"
            type="range"
            min="0"
            max="100"
            value={slideValue}
            onChange={handleSlide}
          />
          <div ref={textRef} className="alarm-ringing-slide-text" aria-hidden="true">
            Slide to squat and rise
          </div>
        </div>
      </div>
    </div>
  );
}

export default AlarmRinging;
