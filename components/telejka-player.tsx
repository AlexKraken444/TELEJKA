"use client";
import type { Caption } from "@/lib/video-details";

import {
  useEffect,
  useRef,
  useState,
  type Ref,
  type VideoHTMLAttributes,
} from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Download,
  MoreHorizontal,
} from "lucide-react";
const stamp = (n: number) =>
  Number.isFinite(n)
    ? Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0")
    : "0:00";
type Props = VideoHTMLAttributes<HTMLVideoElement> & {
  alternateAudio?: string;
  captions?: Caption[];
  captionHotkey?: boolean;
  audio?: boolean;
  round?: boolean;
  name?: string;
  ref?: Ref<HTMLVideoElement>;
};
export function TelejkaPlayer({
  alternateAudio,
  captions = [],
  captionHotkey = false,
  audio = false,
  round = false,
  name = "Медиа",
  ref: outerRef,
  controls: _,
  ...props
}: Props) {
  const [captionsOn, setCaptionsOn] = useState(false);
  useEffect(() => {
    if (!captionHotkey) return;
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.code !== "KeyC" ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        target.closest("input,textarea,select,[contenteditable=true]") ||
        !captions.length
      )
        return;
      e.preventDefault();
      setCaptionsOn((v) => !v);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [captionHotkey, captions.length]);
  const dubbed = useRef<HTMLAudioElement | null>(null);
  const media = useRef<HTMLVideoElement | null>(null),
    root = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false),
    [position, setPosition] = useState(0),
    [duration, setDuration] = useState(0),
    [muted, setMuted] = useState(!!props.muted),
    [menu, setMenu] = useState(false),
    [error, setError] = useState("");
  function bind(el: HTMLVideoElement | null) {
    media.current = el;
    if (typeof outerRef === "function") outerRef(el);
    else if (outerRef) outerRef.current = el;
  }
  useEffect(() => {
    setPosition(0);
    setDuration(0);
    setError("");
  }, [props.src]);
  function syncAudio(play = false) {
    const v = media.current,
      a = dubbed.current;
    if (!alternateAudio || !v || !a) return;
    if (
      a.readyState > 0 && Number.isFinite(v.currentTime) &&
      Math.abs(a.currentTime - v.currentTime) > 0.3
    )
      try { a.currentTime = v.currentTime; } catch { /* Metadata may change while switching tracks. */ }
    a.playbackRate = v.playbackRate;
    a.muted = muted;
    if (play)
      void a
        .play()
        .catch(() =>
          setError(
            "Нажмите воспроизведение, чтобы включить выбранную дорожку.",
          ),
        );
  }
  useEffect(() => {
    const v = media.current;
    if (v) {
      v.muted = !!alternateAudio || muted;
      syncAudio(!v.paused);
    }
    return () => {
      dubbed.current?.pause();
    };
  }, [alternateAudio]);
  async function toggle() {
    const el = media.current;
    if (!el) return;
    if (el.paused) {
      try {
        syncAudio(true);
        await el.play();
        setError("");
      } catch {
        setError("Не удалось воспроизвести файл. Можно скачать оригинал.");
      }
    } else el.pause();
  }
  return (
    <div
      ref={root}
      className={
        "telejka-player" +
        (audio ? " audio-player" : "") +
        (round ? " round-player" : "")
      }
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu(true);
      }}
    >
      <audio
        ref={dubbed}
        src={alternateAudio}
        preload="metadata"
        onLoadedMetadata={() =>
          syncAudio(!!media.current && !media.current.paused)
        }
        onError={() => setError("Аудиодорожка недоступна. Выберите оригинал.")}
      />
      <video
        {...props}
        muted={alternateAudio ? true : props.muted}
        ref={bind}
        playsInline
        controls={false}
        onClick={props.onClick || (() => void toggle())}
        onPlay={(e) => {
          setPlaying(true);
          syncAudio(true);
          props.onPlay?.(e);
        }}
        onPause={(e) => {
          setPlaying(false);
          dubbed.current?.pause();
          props.onPause?.(e);
        }}
        onEnded={(e) => {
          setPlaying(false);
          dubbed.current?.pause();
          props.onEnded?.(e);
        }}
        onTimeUpdate={(e) => {
          setPosition(e.currentTarget.currentTime);
          syncAudio();
          props.onTimeUpdate?.(e);
        }}
        onDurationChange={(e) => {
          setDuration(e.currentTarget.duration);
          props.onDurationChange?.(e);
        }}
        onVolumeChange={(e) => {
          if (!alternateAudio) setMuted(e.currentTarget.muted);
          props.onVolumeChange?.(e);
        }}
        onSeeking={(e) => {
          dubbed.current?.pause();
          props.onSeeking?.(e);
        }}
        onSeeked={(e) => {
          syncAudio(!e.currentTarget.paused);
          props.onSeeked?.(e);
        }}
        onWaiting={(e) => {
          dubbed.current?.pause();
          props.onWaiting?.(e);
        }}
        onPlaying={(e) => {
          syncAudio(true);
          props.onPlaying?.(e);
        }}
        onError={(e) => {
          setError("Этот формат не воспроизводится. Можно скачать оригинал.");
          props.onError?.(e);
        }}
      />
      {captionsOn && captions.some(c => position >= c.start && position < c.end && c.text.trim()) && (
        <div className="telejka-captions" aria-live="off">
          {captions
            .filter((c) => position >= c.start && position < c.end)
            .map((c, i) => (
              <span key={i}>{c.text}</span>
            ))}
        </div>
      )}
      <div className="telejka-player-controls">
        <button
          type="button"
          aria-label={playing ? "Пауза" : "Воспроизвести"}
          onClick={() => void toggle()}
        >
          {playing ? <Pause size={19} /> : <Play size={19} />}
        </button>
        <span>{stamp(position)}</span>
        <input
          aria-label="Позиция воспроизведения"
          type="range"
          min={0}
          max={Number.isFinite(duration) && duration > 0 ? duration : 1}
          step="0.1"
          value={position}
          disabled={!Number.isFinite(duration) || duration <= 0}
          onChange={(e) => {
            if (media.current)
              media.current.currentTime = Number(e.target.value);
            setPosition(Number(e.target.value));
          }}
        />
        <span>{stamp(duration)}</span>
        <button
          type="button"
          aria-label={muted ? "Включить звук" : "Выключить звук"}
          onClick={() => {
            if (alternateAudio && dubbed.current) {
              dubbed.current.muted = !muted;
              setMuted(!muted);
            } else if (media.current)
              media.current.muted = !media.current.muted;
          }}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        {captions.length > 0 && (
          <button
            type="button"
            aria-label="Субтитры (C)"
            title="Субтитры (C)"
            aria-pressed={captionsOn}
            onClick={() => setCaptionsOn((v) => !v)}
          >
            CC
          </button>
        )}
        {!audio && (
          <button
            type="button"
            aria-label="На весь экран"
            onClick={() => {
              const el = media.current as
                | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
                | null;
              if (root.current?.requestFullscreen)
                void root.current.requestFullscreen().catch(() => {});
              else el?.webkitEnterFullscreen?.();
            }}
          >
            <Maximize size={18} />
          </button>
        )}
        <button
          type="button"
          aria-label="Действия с файлом"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          <MoreHorizontal size={19} />
        </button>
      </div>
      {menu && (
        <div className="media-download-menu">
          <a
            href={typeof props.src === "string" ? props.src : undefined}
            download={name}
          >
            <Download size={18} />
            Скачать
          </a>
          <button type="button" onClick={() => setMenu(false)}>
            Закрыть
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
