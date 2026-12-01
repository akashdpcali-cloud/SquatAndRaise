import { useEffect, useRef, useState } from "react";
import "./CameraCounter.css";

const MIN_KEYPOINT_SCORE = 0.3;

function CameraCounter() {
  const videoRef = useRef(null);
  const skeletonCanvasRef = useRef(null);
  const [cameraError, setCameraError] = useState("");
  const [poseError, setPoseError] = useState("");
  const [videoSize, setVideoSize] = useState(null);

  useEffect(() => {
    let isActive = true;
    let cameraStream;
    let detector;
    let poseDetection;
    let adjacentPairs = [];
    let animationFrame;
    let poseErrorLogged = false;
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
        if (isActive) drawPose(poses[0]);
      } catch (error) {
        if (isActive && !poseErrorLogged) {
          poseErrorLogged = true;
          console.error("MoveNet pose detection failed:", error);
          setPoseError("Pose detection could not run on this device.");
        }
      }

      if (isActive) animationFrame = requestAnimationFrame(detectPose);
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
      detector?.dispose();
      cameraStream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <div className="camera-count">
      <div className="camera-count-reverse-count-progress-bar"></div>
      <div className="camera-count-reps-display">15</div>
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
      </div>
    </div>
  );
}

export default CameraCounter;
