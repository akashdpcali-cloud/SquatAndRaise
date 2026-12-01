import { useEffect, useRef, useState } from "react";
import "./CameraCounter.css";

function CameraCounter() {
  const videoRef = useRef(null);
  const [cameraError, setCameraError] = useState("");
  const [videoSize, setVideoSize] = useState(null);

  useEffect(() => {
    let isActive = true;
    let cameraStream;
    const videoElement = videoRef.current;
    const canvas = videoElement?.parentElement;

    const fitVideoToCanvas = () => {
      if (!isActive || !videoElement?.videoWidth || !canvas) return;

      const { width, height } = canvas.getBoundingClientRect();
      const scale = Math.min(
        width / videoElement.videoWidth,
        height / videoElement.videoHeight,
      );

      setVideoSize({
        width: videoElement.videoWidth * scale,
        height: videoElement.videoHeight * scale,
      });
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
      } catch (error) {
        if (isActive) {
          console.error("Failed to start the front camera:", error);
          setCameraError("Allow camera access to see the preview.");
        }
      }
    };

    startCamera();

    return () => {
      isActive = false;
      videoElement?.removeEventListener("loadedmetadata", fitVideoToCanvas);
      window.removeEventListener("resize", fitVideoToCanvas);
      resizeObserver?.disconnect();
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
        {cameraError && (
          <div className="camera-count-error" role="status">
            {cameraError}
          </div>
        )}
      </div>
    </div>
  );
}

export default CameraCounter;
