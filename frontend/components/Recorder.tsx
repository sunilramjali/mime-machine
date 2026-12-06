"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MicOffIcon, Ring, Spinner } from "./ui";

const RECORD_MS = 5000;

type Stage = "starting" | "countdown" | "recording" | "uploading" | "error";

type Props = {
  playerName: string;
  prompt: string;
  onDone: (blob: Blob) => Promise<void>;
};

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}

export default function Recorder({ playerName, prompt, onDone }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const drawRafRef = useRef<number>(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  const [stage, setStage] = useState<Stage>("starting");
  const [count, setCount] = useState(3);
  const [progress, setProgress] = useState(0);
  const [camError, setCamError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [demo, setDemo] = useState(false);

  const cleanupStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const finish = useCallback(
    async (blob: Blob) => {
      cancelAnimationFrame(drawRafRef.current);
      cleanupStream();
      setStage("uploading");
      try {
        await onDoneRef.current(blob);
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : "Upload failed");
        setStage("error");
      }
    },
    [cleanupStream],
  );

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const mime = pickMime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2_500_000 } : undefined);
    } catch {
      rec = new MediaRecorder(stream);
    }
    recorderRef.current = rec;
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || "video/webm" });
      void finish(blob);
    };
    rec.start(200);
    setProgress(0);
    setStage("recording");
  }, [finish]);

  const startCamera = useCallback(async () => {
    setDemo(false);
    setStage("starting");
    setCamError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCount(3);
      setStage("countdown");
    } catch (e) {
      setCamError(
        e instanceof Error && e.name === "NotAllowedError"
          ? "Camera permission was blocked. Allow it in the browser, or record a demo mime."
          : "We couldn't reach a camera. Plug one in, or record a demo mime.",
      );
      setStage("error");
    }
  }, []);

  useEffect(() => {
    void startCamera();
    return () => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      cleanupStream();
      cancelAnimationFrame(drawRafRef.current);
    };
  }, [cleanupStream, startCamera]);

  useEffect(() => {
    if (stage !== "countdown") return;
    setCount(3);
    const t1 = setTimeout(() => setCount(2), 850);
    const t2 = setTimeout(() => setCount(1), 1700);
    const t3 = setTimeout(() => startRecording(), 2550);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [stage, startRecording]);

  useEffect(() => {
    if (stage !== "recording") return;
    const started = performance.now();
    const id = setInterval(() => {
      const p = Math.min(1, (performance.now() - started) / RECORD_MS);
      setProgress(p);
      if (p >= 1) {
        clearInterval(id);
        if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      }
    }, 50);
    return () => clearInterval(id);
  }, [stage]);

  const recordDemo = useCallback(() => {
    cleanupStream();
    setDemo(true);
    setUploadError("");
    setProgress(0);

    const canvas = demoCanvasRef.current || document.createElement("canvas");
    canvas.width = 854;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const stream = canvas.captureStream(30);
    streamRef.current = stream;
    const started = performance.now();

    const draw = (now: number) => {
      const t = (now - started) / 1000;
      ctx.fillStyle = "#0B0B0F";
      ctx.fillRect(0, 0, 854, 480);
      const g = ctx.createRadialGradient(427, 200, 40, 427, 200, 340);
      g.addColorStop(0, "rgba(216,255,62,0.16)");
      g.addColorStop(1, "rgba(216,255,62,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 854, 480);

      // floor
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(120, 400);
      ctx.lineTo(734, 400);
      ctx.stroke();

      // mime figure
      const bob = Math.sin(t * 2.2) * 6;
      ctx.strokeStyle = "#D8FF3E";
      ctx.fillStyle = "#D8FF3E";
      ctx.lineWidth = 12;
      ctx.lineCap = "round";
      // head
      ctx.beginPath();
      ctx.arc(427, 150 + bob, 42, 0, Math.PI * 2);
      ctx.stroke();
      // body
      ctx.beginPath();
      ctx.moveTo(427, 192 + bob);
      ctx.lineTo(427, 300 + bob);
      ctx.stroke();
      // legs
      ctx.beginPath();
      ctx.moveTo(427, 300 + bob);
      ctx.lineTo(380, 392);
      ctx.moveTo(427, 300 + bob);
      ctx.lineTo(474, 392);
      ctx.stroke();
      // arms tilting an invisible kettle
      const tilt = Math.sin(t * 2.2) * 0.35;
      ctx.save();
      ctx.translate(427, 220 + bob);
      ctx.rotate(-0.9 + tilt);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(110, 0);
      ctx.stroke();
      ctx.restore();
      // kettle
      ctx.save();
      ctx.translate(530, 190 + bob + tilt * 60);
      ctx.rotate(tilt);
      ctx.strokeRect(-34, -24, 68, 44);
      ctx.beginPath();
      ctx.moveTo(34, -8);
      ctx.lineTo(58, -18);
      ctx.stroke();
      ctx.restore();
      // pour drops
      for (let i = 0; i < 5; i++) {
        const dy = ((t * 140 + i * 40) % 180) + 210;
        ctx.beginPath();
        ctx.arc(560 + Math.sin(i + t) * 3, dy, 4, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(92,225,255,0.8)";
        ctx.fill();
      }
      // cup
      ctx.strokeStyle = "#5CE1FF";
      ctx.beginPath();
      ctx.moveTo(540, 370);
      ctx.lineTo(580, 370);
      ctx.lineTo(572, 400);
      ctx.lineTo(548, 400);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.font = "700 16px system-ui";
      ctx.fillText("DEMO MIME — no camera needed", 24, 40);
      drawRafRef.current = requestAnimationFrame(draw);
    };
    drawRafRef.current = requestAnimationFrame(draw);

    const mime = pickMime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2_000_000 } : undefined);
    } catch {
      rec = new MediaRecorder(stream);
    }
    recorderRef.current = rec;
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || "video/webm" });
      void finish(blob);
    };
    rec.start(200);
    setStage("recording");
  }, [cleanupStream, finish]);

  const secondsLeft = Math.max(0, Math.ceil((1 - progress) * 5));

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.24em] text-pink">Recording</div>
          <h2 className="display mt-1 text-3xl md:text-4xl">{playerName}&apos;s mime</h2>
        </div>
        <div className="chip max-w-[60vw] truncate">{prompt}</div>
      </div>

      <div className="card scanlines relative overflow-hidden p-2">
        <div className="relative aspect-video overflow-hidden rounded-[22px] bg-black">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full object-cover ${demo ? "opacity-0" : "mirror"}`}
          />
          <canvas
            ref={demoCanvasRef}
            width={854}
            height={480}
            className={`absolute inset-0 h-full w-full object-cover ${demo ? "" : "hidden"}`}
          />

          {demo && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/60 backdrop-blur">
              Demo mime · recorded for real
            </div>
          )}

          {stage === "starting" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70">
              <Spinner className="h-8 w-8 text-lime" />
              <div className="font-bold">Waking up the camera…</div>
              <div className="text-xs text-white/40">Upper body in frame. Nothing is being recorded yet.</div>
            </div>
          )}

          {stage === "countdown" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/30">
              <div className="text-sm font-bold uppercase tracking-[0.3em] text-lime">Get in position</div>
              <div key={count} className="display animate-pop text-[10rem] leading-none text-white title-shadow">
                {count}
              </div>
              <div className="text-sm text-white/60">No talking. No props. Just the action.</div>
            </div>
          )}

          {stage === "recording" && (
            <>
              <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-pink px-4 py-2 text-sm font-bold text-white shadow-pink">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
                REC
              </div>
              <div className="absolute right-4 top-4">
                <div className="rotate-[-4deg] rounded-2xl border-2 border-lime bg-lime px-5 py-2 text-2xl font-black tracking-[0.15em] text-ink shadow-lime">
                  SILENT!
                </div>
              </div>
              <div className="absolute bottom-4 right-4 rounded-full bg-black/60 p-1 backdrop-blur">
                <Ring progress={progress} size={132} stroke={9}>
                  <div className="text-center">
                    <div className="display text-5xl">{secondsLeft}</div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/50">seconds</div>
                  </div>
                </Ring>
              </div>
              <div className="absolute bottom-4 left-4 flex items-center gap-2 rounded-full bg-black/50 px-4 py-2 text-xs text-white/70">
                <MicOffIcon className="h-4 w-4 text-pink" />
                Video only — we never record audio
              </div>
              {!demo && (
                <div className="pointer-events-none absolute inset-8 hidden items-center justify-center md:flex">
                  <div className="framing-oval h-[78%] w-[42%] opacity-60" />
                </div>
              )}
            </>
          )}

          {stage === "uploading" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80">
              <Spinner className="h-9 w-9 text-lime" />
              <div className="display text-3xl">Sending to the Foley artist…</div>
              <div className="text-sm text-white/40">Mirelo is listening to your body language.</div>
            </div>
          )}

          {stage === "error" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/85 p-6 text-center">
              <MicOffIcon className="h-10 w-10 text-pink" />
              <div className="max-w-md text-sm text-white/70">{uploadError || camError}</div>
              <div className="flex flex-wrap justify-center gap-2">
                <button onClick={() => void startCamera()} className="btn-ghost btn-small">
                  Try the camera again
                </button>
                <button onClick={recordDemo} className="btn-primary btn-small">
                  Record a demo mime
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-white/35">
        <span>
          {stage === "recording" ? "Keep the action big and in frame." : "5 seconds. One action. Zero sound."}
        </span>
        {stage !== "recording" && stage !== "uploading" && !demo && (
          <button onClick={recordDemo} className="font-bold text-white/40 underline-offset-4 hover:text-lime hover:underline">
            No camera? Record a demo mime
          </button>
        )}
      </div>
    </main>
  );
}
