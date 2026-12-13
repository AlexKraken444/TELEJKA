"use client";
import { useEffect, useRef, useState } from "react";
import { AudioLines, Mic, PhoneOff, SkipForward, Send } from "lucide-react";
import { stopAI } from "@/lib/local-ai";
export function Voice({
  ask,
  close,
}: {
  ask: (text: string) => Promise<string | undefined>;
  close: (error?: string) => void;
}) {
  const [phase, set] = useState("Подключение");
  const action = useRef(() => {});
  const latest = useRef({ ask, close });
  useEffect(() => {
    latest.current = { ask, close };
  });
  useEffect(() => {
    let stream: MediaStream | undefined,
      ctx: AudioContext | undefined,
      rec: MediaRecorder | undefined,
      timer = 0,
      dead = false,
      speaking = false,
      waiting = false;
    const controller = new AbortController();
    function cleanup() {
      if (dead) return;
      dead = true;
      controller.abort();
      clearInterval(timer);
      if (rec?.state === "recording") rec.stop();
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      if (speaking) speechSynthesis.cancel();
      if (waiting) stopAI();
    }
    function finish(error?: string) {
      if (!dead) {
        cleanup();
        latest.current.close(error);
      }
    }
    function hidden() {
      if (document.hidden) finish();
    }
    document.addEventListener("visibilitychange", hidden);
    function speak(text: string) {
      if (dead) return;
      set("Отвечаю");
      speaking = true;
      const utterance = new SpeechSynthesisUtterance(
        text.replace(/[*_#]/g, "").slice(0, 1200),
      );
      utterance.lang = "ru-RU";
      let ended = false;
      const next = () => {
        if (dead || ended) return;
        ended = true;
        speaking = false;
        setTimeout(listen, 250);
      };
      action.current = () => {
        next();
        speechSynthesis.cancel();
      };
      utterance.onend = next;
      utterance.onerror = () => {
        if (!ended)
          finish(
            "Не удалось озвучить ответ. Проверьте голос синтеза речи на устройстве.",
          );
      };
      speechSynthesis.speak(utterance);
    }
    async function processAudio(blob: Blob) {
      try {
        set("Распознаю речь");
        const r = await fetch("/api/ai", {
          method: "POST",
          body: blob,
          signal: controller.signal,
        });
        const result = await r.json();
        if (dead) return;
        if (r.status === 422) {
          listen();
          return;
        }
        if (!r.ok) throw Error(result.error || "Не удалось распознать речь.");
        set("Думаю");
        waiting = true;
        const answer = await latest.current.ask(result.text);
        waiting = false;
        if (dead) return;
        if (answer) speak(answer);
        else finish();
      } catch (e) {
        finish((e as Error).message);
      }
    }
    function listen() {
      if (dead || !stream || !ctx) return;
      try {
        const track = stream.getAudioTracks()[0];
        track.enabled = true;
        const mimeType = [
          "audio/webm;codecs=opus",
          "audio/mp4",
          "audio/ogg;codecs=opus",
        ].find((t) => MediaRecorder.isTypeSupported(t));
        if (!mimeType)
          throw Error("Формат записи не поддерживается браузером.");
        const recorder = (rec = new MediaRecorder(stream, {
          mimeType,
          audioBitsPerSecond: 64000,
        }));
        const parts: Blob[] = [];
        const meter = ctx.createAnalyser();
        meter.fftSize = 2048;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(meter);
        const samples = new Float32Array(meter.fftSize);
        let last = 0,
          hits = 0,
          manual = false;
        const start = performance.now();
        recorder.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data);
        };
        recorder.onerror = () => finish("Ошибка записи микрофона.");
        recorder.onstop = () => {
          source.disconnect();
          meter.disconnect();
          if (dead) return;
          if (!last && !manual) {
            listen();
            return;
          }
          void processAudio(new Blob(parts, { type: mimeType.split(";")[0] }));
        };
        function end() {
          if (dead || recorder.state !== "recording") return;
          clearInterval(timer);
          track.enabled = false;
          recorder.stop();
        }
        action.current = () => {
          manual = true;
          end();
        };
        recorder.start();
        set("Слушаю");
        timer = window.setInterval(() => {
          meter.getFloatTimeDomainData(samples);
          let energy = 0;
          for (const v of samples) energy += v * v;
          const now = performance.now();
          if (Math.sqrt(energy / samples.length) > 0.016) {
            if (++hits >= 3) {
              if (!last) set("Говорите");
              last = now;
            }
          } else hits = 0;
          if ((last && now - last > 1250) || now - start > 45000) end();
        }, 60);
      } catch (e) {
        finish((e as Error).message);
      }
    }
    async function start() {
      try {
        if (
          !navigator.mediaDevices?.getUserMedia ||
          !window.MediaRecorder ||
          !window.speechSynthesis ||
          !window.AudioContext
        )
          return finish(
            "Для голосового режима нужен браузер с микрофоном и озвучкой текста.",
          );
        ctx = new AudioContext();
        void ctx.resume().catch(() => finish("Не удалось включить звук."));
        const mic = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (dead) {
          mic.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = mic;
        stream.getAudioTracks()[0].onended = () => finish("Микрофон отключён.");
        listen();
      } catch {
        finish(
          "Не удалось включить микрофон. Проверьте разрешение в браузере.",
        );
      }
    }
    const init = setTimeout(start, 0);
    return () => {
      clearTimeout(init);
      document.removeEventListener("visibilitychange", hidden);
      cleanup();
    };
  }, []);
  const listening = phase === "Слушаю" || phase === "Говорите";
  return (
    <div className="ai-voice">
      <div
        className="ai-signal"
        data-active={phase === "Говорите" || phase === "Отвечаю"}
      >
        {listening ? <Mic /> : <AudioLines />}
      </div>
      <div role="status">
        {phase}
        <small>{listening ? "Пауза отправит фразу" : "Голосовой режим"}</small>
      </div>
      {(listening || phase === "Отвечаю") && (
        <button
          type="button"
          aria-label={listening ? "Отправить фразу" : "Прервать ответ"}
          onClick={() => action.current()}
        >
          {listening ? <Send /> : <SkipForward />}
        </button>
      )}
      <button
        type="button"
        className="ai-end"
        aria-label="Завершить разговор"
        onClick={() => close()}
      >
        <PhoneOff />
      </button>
    </div>
  );
}
