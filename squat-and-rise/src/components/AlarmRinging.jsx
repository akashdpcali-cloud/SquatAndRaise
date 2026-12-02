import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { FaArrowRight } from "react-icons/fa";
import "./AlarmRinging.css";

function AlarmRinging({ alarm, onStart }) {
  const [slideValue, setSlideValue] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);
  const trackRef = useRef(null);
  const handleRef = useRef(null);
  const textRef = useRef(null);
  const idleAnimationRef = useRef(null);

  useEffect(() => {
    if (!trackRef.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setTrackWidth(entry.contentRect.width));
    observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const animation = gsap.timeline({ repeat: -1, yoyo: true });
    animation.to(handleRef.current, { scale: 1.06, duration: 0.8, ease: "sine.inOut" }, 0);
    animation.to(textRef.current, { opacity: 0.68, x: 4, duration: 0.8, ease: "sine.inOut" }, 0);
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

  const handleLeft = 8 + Math.max(0, trackWidth - 72) * slideValue / 100;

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

        <div className="alarm-ringing-slide-label">
          <span>READY WHEN YOU ARE</span>
          <strong>Slide to squat and rise</strong>
          <small>Slide to silence the alarm and start your workout</small>
        </div>
        <div className="alarm-ringing-slide-track" ref={trackRef}>
          <div className="alarm-ringing-slide-fill" style={{ width: `${handleLeft + 56}px` }} />
          <input
            aria-label="Slide to start your squat and rise workout"
            type="range"
            min="0"
            max="100"
            value={slideValue}
            onChange={handleSlide}
          />
          <div
            className="alarm-ringing-slide-handle"
            ref={handleRef}
            style={{ left: `${handleLeft}px` }}
            aria-hidden="true"
          >
            <FaArrowRight />
          </div>
          <div className="alarm-ringing-slide-text" ref={textRef} aria-hidden="true">
            <span>{slideValue > 0 ? "KEEP SLIDING" : "SLIDE TO BEGIN"}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AlarmRinging;
