import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import "./CameraCounter.css";

const MIN_KEYPOINT_SCORE = 0.3;
const MIN_SQUAT_KEYPOINT_SCORE = 0.4;

function getKneeAngles(pose) {
  const keypoints = new Map(pose.keypoints.map((keypoint) => [keypoint.name, keypoint]));
  const sides = ["left", "right"];
  const angles = [];

  for (const side of sides) {
    const hip = keypoints.get(`${side}_hip`);
    const knee = keypoints.get(`${side}_knee`);
    const ankle = keypoints.get(`${side}_ankle`);

    if (
      !hip ||
      !knee ||
      !ankle ||
      (hip.score ?? 0) < MIN_SQUAT_KEYPOINT_SCORE ||
      (knee.score ?? 0) < MIN_SQUAT_KEYPOINT_SCORE ||
      (ankle.score ?? 0) < MIN_SQUAT_KEYPOINT_SCORE
    ) {
      continue;
    }

    const upperLeg = { x: hip.x - knee.x, y: hip.y - knee.y };
    const lowerLeg = { x: ankle.x - knee.x, y: ankle.y - knee.y };
    const upperLength = Math.hypot(upperLeg.x, upperLeg.y);
    const lowerLength = Math.hypot(lowerLeg.x, lowerLeg.y);

    if (upperLength === 0 || lowerLength === 0) continue;

    const cosine =
      (upperLeg.x * lowerLeg.x + upperLeg.y * lowerLeg.y) /
      (upperLength * lowerLength);
    angles.push((Math.acos(Math.max(-1, Math.min(1, cosine))) * 180) / Math.PI);
  }

  return angles;
}

function getHipKneeDepth(pose) {
  const keypoints = new Map(pose.keypoints.map((keypoint) => [keypoint.name, keypoint]));
  const depths = [];

  for (const side of ["left", "right"]) {
    const hip = keypoints.get(`${side}_hip`);
    const knee = keypoints.get(`${side}_knee`);

    if (
      hip &&
      knee &&
      (hip.score ?? 0) >= MIN_SQUAT_KEYPOINT_SCORE &&
      (knee.score ?? 0) >= MIN_SQUAT_KEYPOINT_SCORE
    ) {
      // MoveNet image coordinates increase downward, so hip.y >= knee.y
      // means the hip has reached knee level or lower.
      depths.push(hip.y >= knee.y);
    }
  }

  return depths;
}

function CameraCounter({
  onComplete,
  onInactivityTimeout,
  targetReps = 5,
  isAlarmWorkout = false,
  timerPaused = false,
  timerResetKey = 0,
}) {
  const videoRef = useRef(null);
  const skeletonCanvasRef = useRef(null);
  const inactivityBarRef = useRef(null);
  const timerPausedRef = useRef(timerPaused);
  const [cameraError, setCameraError] = useState("");
  const [poseError, setPoseError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [videoSize, setVideoSize] = useState(null);
  const [repsRemaining, setRepsRemaining] = useState(targetReps);
  const [poseReady, setPoseReady] = useState(false);

  useEffect(() => {
    timerPausedRef.current = timerPaused;
  }, [timerPaused]);

  useEffect(() => {
    if (!isAlarmWorkout || !poseReady || timerPaused || !inactivityBarRef.current) {
      return undefined;
    }

    const progressBar = inactivityBarRef.current;
    gsap.killTweensOf(progressBar);

    const countdown = gsap.timeline({
      onComplete: () => onInactivityTimeout?.(),
    });
    countdown
      .set(progressBar, { scaleX: 1, backgroundColor: "#22c55e" })
      .to(progressBar, { scaleX: 0, duration: 20, ease: "none" }, 0)
      .to(progressBar, { backgroundColor: "#f59e0b", duration: 10, ease: "none" }, 0)
      .to(progressBar, { backgroundColor: "#ef4444", duration: 10, ease: "none" }, 10);

    return () => {
      countdown.kill();
      gsap.killTweensOf(progressBar);
    };
  }, [
    isAlarmWorkout,
    onInactivityTimeout,
    poseReady,
    repsRemaining,
    timerPaused,
    timerResetKey,
  ]);

  useEffect(() => {
    let isActive = true;
    let cameraStream;
    let detector;
    let poseDetection;
    let adjacentPairs = [];
    let animationFrame;
    let completionTimer;
    let formMessageTimer;
    let poseErrorLogged = false;
    let squatPhase = "waiting-for-standing";
    let bentFrames = 0;
    let upFrames = 0;
    let repsLeft = targetReps;
    const videoElement = videoRef.current;
    const canvas = videoElement?.parentElement;
    const skeletonCanvas = skeletonCanvasRef.current;
    const drawPose = (pose) => {
      if (!poseDetection || !skeletonCanvas || !videoElement) return;

      const context = skeletonCanvas.getContext("2d");
      if (!context) return;

      context.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
      if (!pose) return;

      const keypoints = pose.keypoints;
      const lineWidth = Math.max(3, videoElement.videoWidth * 0.006);
      const pointRadius = Math.max(4, videoElement.videoWidth * 0.008);

      context.strokeStyle = "#1e90ff";
      context.lineWidth = lineWidth;
      context.lineCap = "round";
      context.lineJoin = "round";

      for (const [startIndex, endIndex] of adjacentPairs) {
        const start = keypoints[startIndex];
        const end = keypoints[endIndex];

        if (
          (start.score ?? 0) < MIN_KEYPOINT_SCORE ||
          (end.score ?? 0) < MIN_KEYPOINT_SCORE
        ) {
          continue;
        }

        context.beginPath();
        context.moveTo(start.x, start.y);
        context.lineTo(end.x, end.y);
        context.stroke();
      }

      context.fillStyle = "#1e90ff";
      for (const keypoint of keypoints) {
        if ((keypoint.score ?? 0) < MIN_KEYPOINT_SCORE) continue;

        context.beginPath();
        context.arc(keypoint.x, keypoint.y, pointRadius, 0, Math.PI * 2);
        context.fill();
      }
    };

    const detectPose = async () => {
      if (!isActive || !detector) return;

      try {
        const poses = await detector.estimatePoses(videoElement);
        if (isActive) {
          const pose = poses[0];
          drawPose(pose);
          updateSquatCount(pose);
        }
      } catch (error) {
        if (isActive && !poseErrorLogged) {
          poseErrorLogged = true;
          console.error("MoveNet pose detection failed:", error);
          setPoseError("Pose detection could not run on this device.");
        }
      }

      if (isActive) animationFrame = requestAnimationFrame(detectPose);
    };

    const updateSquatCount = (pose) => {
      if (timerPausedRef.current) {
        squatPhase = "waiting-for-standing";
        bentFrames = 0;
        upFrames = 0;
        return;
      }
      if (!pose || repsLeft === 0) return;

      const kneeAngles = getKneeAngles(pose);
      const hipKneeDepths = getHipKneeDepth(pose);
      if (kneeAngles.length === 0 || hipKneeDepths.length === 0) {
        bentFrames = 0;
        upFrames = 0;
        return;
      }

      const isStanding = kneeAngles.every((angle) => angle >= 160);
      const isDeepSquat = hipKneeDepths.every(Boolean);
      const isBending = kneeAngles.some((angle) => angle < 150);

      if (isStanding) {
        upFrames += 1;
        bentFrames = 0;

        if (squatPhase === "waiting-for-standing" && upFrames >= 3) {
          squatPhase = "standing";
        } else if (
          (squatPhase === "partial" || squatPhase === "deep") &&
          upFrames >= 3
        ) {
          if (squatPhase === "deep") {
            repsLeft -= 1;
            setRepsRemaining(repsLeft);

            if (repsLeft === 0) {
              completionTimer = window.setTimeout(() => {
                if (isActive) onComplete?.();
              }, 600);
            }
          } else {
            setFormMessage("Not a full range of motion squat.");
            window.clearTimeout(formMessageTimer);
            formMessageTimer = window.setTimeout(() => {
              if (isActive) setFormMessage("");
            }, 2200);
          }

          squatPhase = "standing";
        }
        return;
      }

      upFrames = 0;

      if (isDeepSquat) {
        bentFrames += 1;
        if (bentFrames >= 3 && squatPhase !== "waiting-for-standing") {
          squatPhase = "deep";
        }
        return;
      }

      if (isBending) {
        bentFrames += 1;
        if (bentFrames >= 3 && squatPhase === "standing") {
          squatPhase = "partial";
        }
        return;
      }

      bentFrames = 0;
    };

    const fitVideoToCanvas = () => {
      if (
        !isActive ||
        !videoElement?.videoWidth ||
        !canvas ||
        !skeletonCanvas
      ) {
        return;
      }

      const { width, height } = canvas.getBoundingClientRect();
      const scale = Math.min(
        width / videoElement.videoWidth,
        height / videoElement.videoHeight,
      );

      setVideoSize({
        width: videoElement.videoWidth * scale,
        height: videoElement.videoHeight * scale,
      });

      if (skeletonCanvas.width !== videoElement.videoWidth) {
        skeletonCanvas.width = videoElement.videoWidth;
      }
      if (skeletonCanvas.height !== videoElement.videoHeight) {
        skeletonCanvas.height = videoElement.videoHeight;
      }
    };

    videoElement?.addEventListener("loadedmetadata", fitVideoToCanvas);
    window.addEventListener("resize", fitVideoToCanvas);

    const resizeObserver =
      canvas && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(fitVideoToCanvas)
        : null;
    resizeObserver?.observe(canvas);

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera access requires a secure HTTPS connection.");
        return;
      }

      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "user" } },
        });

        if (!isActive) {
          cameraStream.getTracks().forEach((track) => track.stop());
          return;
        }

        videoElement.srcObject = cameraStream;
        await videoElement.play();
        fitVideoToCanvas();

        const cameraTrack = cameraStream.getVideoTracks()[0];
        const minimumZoom = cameraTrack.getCapabilities?.().zoom?.min;

        if (Number.isFinite(minimumZoom)) {
          try {
            await cameraTrack.applyConstraints({
              advanced: [{ zoom: minimumZoom }],
            });
          } catch (error) {
            console.debug("Camera does not allow changing zoom:", error);
          }
        }

        const [poseDetectionModule, tensorflow] = await Promise.all([
          import("@tensorflow-models/pose-detection/dist/index.js"),
          import("@tensorflow/tfjs-core"),
          import("@tensorflow/tfjs-backend-webgl"),
        ]);

        poseDetection = poseDetectionModule.default ?? poseDetectionModule;
        adjacentPairs = poseDetection.util.getAdjacentPairs(
          poseDetection.SupportedModels.MoveNet,
        );

        await tensorflow.setBackend("webgl");
        await tensorflow.ready();
        const loadedDetector = await poseDetection.createDetector(
          poseDetection.SupportedModels.MoveNet,
          {
            modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
            enableSmoothing: true,
          },
        );

        if (!isActive) {
          loadedDetector.dispose();
          return;
        }

        detector = loadedDetector;
        setPoseReady(true);
        animationFrame = requestAnimationFrame(detectPose);
      } catch (error) {
        if (isActive) {
          console.error("Failed to start the camera or MoveNet:", error);
          if (!cameraStream) {
            setCameraError("Allow camera access to see the preview.");
          } else {
            setPoseError("Pose model could not be loaded. Check your connection.");
          }
        }
      }
    };

    startCamera();

    return () => {
      isActive = false;
      videoElement?.removeEventListener("loadedmetadata", fitVideoToCanvas);
      window.removeEventListener("resize", fitVideoToCanvas);
      resizeObserver?.disconnect();
      cancelAnimationFrame(animationFrame);
      window.clearTimeout(completionTimer);
      window.clearTimeout(formMessageTimer);
      detector?.dispose();
      cameraStream?.getTracks().forEach((track) => track.stop());
    };
  }, [onComplete, targetReps]);

  return (
    <div className="camera-count">
      <div
        ref={inactivityBarRef}
        className="camera-count-reverse-count-progress-bar"
        aria-hidden="true"
      />
      <div className="camera-count-reps-display">{repsRemaining}</div>
      <div className="camera-count-display-canvas">
        <video
          ref={videoRef}
          className="camera-count-video"
          autoPlay
          muted
          playsInline
          style={videoSize ?? undefined}
          aria-label="Front camera preview"
        />
        <canvas
          ref={skeletonCanvasRef}
          className="camera-count-skeleton"
          style={videoSize ?? undefined}
          aria-hidden="true"
        />
        {cameraError && (
          <div className="camera-count-error" role="status">
            {cameraError}
          </div>
        )}
        {poseError && (
          <div className="camera-count-error" role="status">
            {poseError}
          </div>
        )}
        {formMessage && (
          <div className="camera-count-form-message" role="status">
            {formMessage}
          </div>
        )}
        {!poseReady && !cameraError && !poseError && (
          <div className="camera-count-loading" role="status" aria-live="polite">
            <div className="camera-count-loading-spinner" aria-hidden="true" />
            <span>Preparing camera and pose detection…</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default CameraCounter;
