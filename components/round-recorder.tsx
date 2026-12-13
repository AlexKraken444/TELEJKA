"use client";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { Video, Square, X } from "lucide-react";
export function RoundRecorder({
  onFile,
  disabled,
  verification = false,
}: {
  verification?: boolean;
  onFile: (file: File) => void;
  disabled: boolean;
}) {
  const [recording, setRecording] = useState(false),
    [busy, setBusy] = useState(false),
    [seconds, setSeconds] = useState(0),
    [error, setError] = useState("");
  const preview = useRef<HTMLVideoElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    alive = useRef(true),
    cancelled = useRef(false),
    finished = useRef(false),
    pending = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cancelled.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(() => {
    if (!recording) return;
    if (preview.current) preview.current.srcObject = stream.current;
    const timer = setInterval(
      () => setSeconds((n) => Math.min(n + 1, 60)),
      1000,
    );
    const limit = setTimeout(finish, 60000);
    return () => {
      clearInterval(timer);
      clearTimeout(limit);
    };
  }, [recording]);
  function finish() {
    if (recorder.current?.state === "recording") {
      finished.current = true;
      recorder.current.stop();
    }
  }
  async function start() {
    if (pending.current || recording) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      )
        throw Error("Браузер не поддерживает запись видео.");
      const s = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: {
          facingMode: "user",
          width: { ideal: 480 },
          height: { ideal: 480 },
        },
      });
      if (!alive.current) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = s;
      const mime = [
        "video/mp4",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(s, {
        ...(mime ? { mimeType: mime } : {}),
        videoBitsPerSecond: 800000,
      });
      recorder.current = r;
      const chunks: Blob[] = [];
      cancelled.current = false;
      finished.current = false;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onerror = () => {
        cancelled.current = true;
        s.getTracks().forEach((t) => t.stop());
        if (alive.current) {
          setRecording(false);
          setError("Запись прервалась. Попробуйте ещё раз.");
        }
      };
      r.onstop = () => {
        s.getTracks().forEach((t) => t.stop());
        if (!alive.current) return;
        setRecording(false);
        if (cancelled.current) return;
        if (verification && !finished.current) {
          setError("Запись прервалась. Видео не отправлено.");
          return;
        }
        const type = r.mimeType.split(";")[0],
          blob = new Blob(chunks, { type });
        if (!blob.size || blob.size > 25 * 1024 * 1024) {
          setError("Не удалось сохранить видео: размер должен быть до 25 МБ.");
          return;
        }
        onFile(
          new File(
            [blob],
            (verification ? "Верификация-" : "Кружок-") +
              Date.now() +
              (type.includes("mp4") ? ".mp4" : ".webm"),
            { type },
          ),
        );
      };
      r.start(1000);
      setSeconds(0);
      setRecording(true);
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      if (alive.current)
        setError(
          e instanceof Error ? e.message : "Не удалось включить камеру.",
        );
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div className="round-recorder">
      {recording ? (
        createPortal(
          <div className="round-record-panel">
            <video ref={preview} autoPlay muted playsInline />
            <span>0:{String(seconds).padStart(2, "0")} / 1:00</span>
            <button
              type="button"
              aria-label={
                verification ? "Завершить и отправить" : "Завершить кружок"
              }
              onClick={finish}
            >
              <Square size={20} />
            </button>
            <button
              type="button"
              aria-label="Отменить запись"
              onClick={() => {
                cancelled.current = true;
                recorder.current?.state === "recording" &&
                  recorder.current.stop();
              }}
            >
              <X size={20} />
            </button>
          </div>,
          document.body,
        )
      ) : (
        <button
          type="button"
          className={verification ? "secondary" : undefined}
          disabled={disabled || busy}
          onClick={() => void start()}
          aria-label={verification ? "Записать видео" : "Записать кружок"}
        >
          <Video size={20} />
          {verification && " Записать видео"}
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
