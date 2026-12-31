"use client";
/**
 * Mandatory webcam for exams that use it.
 *  - The exam cannot begin until the camera is on (ExamScreen waits for status "ready").
 *  - If the camera is turned off or blocked mid-exam, a "camera_off" event is logged and the screen is
 *    covered until it is back on (the server timer keeps running).
 *  - Face detection runs ON THE DEVICE (MediaPipe from a CDN). After ~10 s of "no face" or "more than one
 *    face", ONE small photo (320×240 JPEG) is stored as a flag, then nothing for 60 s. No video is recorded.
 *  - Camera events never auto-submit the paper (false positives happen); the coach reviews them.
 */
import { useEffect, useRef, useState } from "react";

const VISION = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

export type CamStatus = "asking" | "denied" | "off" | "starting" | "ready";

interface Detector {
  detectForVideo(v: HTMLVideoElement, t: number): { detections: unknown[] };
  close(): void;
}

async function report(attemptId: string, kind: "no_face" | "multi_face" | "camera_off", v?: HTMLVideoElement | null) {
  const fd = new FormData();
  fd.append("kind", kind);
  if (v && kind !== "camera_off") {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 240;
    c.getContext("2d")!.drawImage(v, 0, 0, 320, 240);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.6));
    if (blob) fd.append("image", blob, "snap.jpg");
  }
  await fetch(`/api/attempts/${attemptId}/snapshot`, { method: "POST", body: fd }).catch(() => undefined);
}

export function WebcamMonitor({ attemptId, active, onStatus, practice = false }: { attemptId: string; active: boolean; onStatus?: (s: CamStatus) => void; practice?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatusState] = useState<CamStatus>("asking");
  const [faces, setFaces] = useState<number | null>(null);
  const [detecting, setDetecting] = useState<"loading" | "on" | "unavailable">("loading");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [why, setWhy] = useState<"insecure" | "nocam" | "busy" | "blocked" | null>(null);
  const send = (kind: "no_face" | "multi_face" | "camera_off", v?: HTMLVideoElement | null) => (practice ? Promise.resolve() : report(attemptId, kind, v));
  const setStatus = (s: CamStatus) => {
    setStatusState(s);
    onStatus?.(s);
  };

  async function allow() {
    // Browsers allow the camera only on https:// (or localhost).
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setWhy("insecure");
      return setStatus("denied");
    }
    try {
      setStatus("starting");
      setWhy(null);
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" }, audio: false });
      s.getVideoTracks().forEach((t) =>
        t.addEventListener("ended", () => {
          setStream(null);
          setStatus("off");
          if (active) void send("camera_off");
        }),
      );
      setStream(s);
      setStatus("ready");
    } catch (e) {
      const name = (e as DOMException)?.name;
      setWhy(name === "NotFoundError" || name === "OverconstrainedError" ? "nocam" : name === "NotReadableError" || name === "AbortError" ? "busy" : "blocked");
      setStatus("denied");
    }
  }

  // Try straight away (no prompt if permission was given before).
  useEffect(() => {
    void allow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!stream || !video.current) return;
    video.current.srcObject = stream;
    void video.current.play().catch(() => undefined);
  }, [stream]);

  // Face detection while the exam is running.
  useEffect(() => {
    if (!stream || !active) return;
    let detector: Detector | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let streak = { kind: "", n: 0 };
    let cooldownUntil = 0;
    let stopped = false;
    (async () => {
      try {
        const vision = await import(/* webpackIgnore: true */ `${VISION}/vision_bundle.mjs`);
        const files = await vision.FilesetResolver.forVisionTasks(`${VISION}/wasm`);
        detector = (await vision.FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: "CPU" }, runningMode: "VIDEO", minDetectionConfidence: 0.5 })) as Detector;
        if (stopped) return detector.close();
        setDetecting("on");
        timer = setInterval(async () => {
          const v = video.current;
          if (!detector || !v || v.readyState < 2 || document.visibilityState !== "visible") return;
          const n = detector.detectForVideo(v, performance.now()).detections.length;
          setFaces(n);
          const kind = n === 0 ? "no_face" : n > 1 ? "multi_face" : "";
          streak = kind && kind === streak.kind ? { kind, n: streak.n + 1 } : { kind, n: kind ? 1 : 0 };
          if (streak.n >= 2 && Date.now() > cooldownUntil) {
            cooldownUntil = Date.now() + 60_000;
            streak = { kind: "", n: 0 };
            await send(kind as "no_face" | "multi_face", v);
          }
        }, 5000);
      } catch (e) {
        console.error("face check unavailable", e);
        setDetecting("unavailable");
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      detector?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, active, attemptId]);

  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  const blocked = status === "denied" || status === "off" || status === "asking";
  return (
    <>
      {blocked && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-labelledby="cam-title">
          <div className="max-w-md rounded-2xl bg-surface p-6">
            <h2 id="cam-title" className="text-xl font-bold">
              {status === "off" ? "Camera turned off" : "Camera required"}
            </h2>
            <p className="mt-2 text-sm">
              {status === "off"
                ? "This was recorded. Turn the camera back on to continue — the exam timer keeps running."
                : status === "denied"
                  ? why === "insecure"
                    ? "The camera only works on the secure app link (https://…). Open the exam from the online app address, not a 192.168… address."
                    : why === "nocam"
                      ? "No camera was found. Connect a webcam (or use a laptop with a built-in camera), then press Try again."
                      : why === "busy"
                        ? "Another app is using the camera (Zoom, Teams, Camera app…). Close it, then press Try again."
                        : "The camera is blocked. Click the camera/lock icon in the address bar, choose Allow, then press Try again."
                  : "This exam needs your webcam. The face check runs on this device; one small photo is kept only if no face or more than one face is seen. No video is recorded."}
            </p>
            <button type="button" className="mt-4 min-h-tap rounded-lg bg-brand px-5 font-semibold text-white dark:text-black" onClick={allow}>
              {status === "asking" ? "Allow camera" : "Try again"}
            </button>
          </div>
        </div>
      )}
      <div className="fixed bottom-24 right-2 z-40 w-28 overflow-hidden rounded-lg border border-line bg-surface text-[11px] shadow lg:bottom-10" aria-live="polite">
        <video ref={video} muted playsInline className="h-20 w-full bg-black object-cover" aria-label="Your camera preview" />
        <div className="px-1 py-0.5 text-center">
          {status !== "ready"
            ? "Camera off"
            : !active
              ? "Camera on ✓"
              : detecting === "loading"
                ? "Starting face check…"
                : detecting === "unavailable"
                  ? "Camera on ✓"
                  : faces === 1
                    ? "Face visible ✓"
                    : faces === 0
                      ? <span className="text-bad">No face seen</span>
                      : faces && faces > 1
                        ? <span className="text-bad">More than one face</span>
                        : "Checking…"}
        </div>
      </div>
    </>
  );
}
