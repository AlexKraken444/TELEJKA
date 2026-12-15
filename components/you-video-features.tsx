"use client";
import { useEffect, useRef, useState } from "react";
import { cleanAutomaticCaptions, VIDEO_CATEGORIES, type VideoDetails } from "@/lib/video-details";
import { parseSubtitles } from "@/lib/subtitles";
import { TelejkaPlayer } from "./telejka-player";
import { RichText } from "./rich-text";
import { api, errorText } from "./shared";
import { loadAttachment, uploadFiles, type Attachment } from "./media";
import { useVideoAmbient } from "./use-video-ambient";
import { SubtitleTimeline } from "./subtitle-timeline";
type Sub = NonNullable<VideoDetails["subtitleTracks"]>[number];
type Dub = NonNullable<VideoDetails["audioTracks"]>[number];
async function processVideo(
  id: string,
  action: "transcribe" | "summary",
  category?: string,
): Promise<VideoDetails> {
  const response = await fetch("/api/video-ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, action, category }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Обработка не удалась.");
  return data;
}
export function YouPlayer({
  file,
  cover,
}: {
  file?: Attachment;
  cover?: Attachment;
}) {
  const [poster, setPoster] = useState(""),
    [error, setError] = useState(""),
    [details, setDetails] = useState<VideoDetails | null>(null),
    [owned, setOwned] = useState(false),
    [busy, setBusy] = useState(false),
    [sub, setSub] = useState("auto"),
    [dub, setDub] = useState(""),
    [editing, setEditing] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  const url = file ? "/api/media/" + file.id + "?scope=you" : "";
  useVideoAmbient(ref, url);
  useEffect(() => {
    let alive = true,
      object = "";
    setPoster("");
    if (cover)
      void loadAttachment(cover)
        .then((blob) => {
          if (alive) {
            object = URL.createObjectURL(blob);
            setPoster(object);
          }
        })
        .catch(() => {});
    return () => {
      alive = false;
      if (object) URL.revokeObjectURL(object);
    };
  }, [cover?.id]);
  useEffect(() => {
    let alive = true;
    setError("");
    setDetails(null);
    setOwned(false);
    setSub("auto");
    setDub("");
    if (file)
      void api<{ videoData: VideoDetails | null; owned: boolean }>(
        "uploads/" + file.id,
      )
        .then((info) => {
          if (alive) {
            setDetails(info.videoData ? cleanAutomaticCaptions(info.videoData) : null);
            setOwned(info.owned);
          }
        })
        .catch((e) => {
          if (alive) setError(errorText(e));
        });
    return () => {
      alive = false;
    };
  }, [file?.id]);
  const subtitles =
    sub === "auto"
      ? details?.segments
      : details?.subtitleTracks?.[Number(sub)]?.segments;
  return (
    <>
      <div className="you-player">
        {url && (
          <TelejkaPlayer
            ref={ref}
            src={url}
            preload="metadata"
            name={file?.name}
            poster={poster || undefined}
            playsInline
            autoPlay
            captions={subtitles}
            captionHotkey
            alternateAudio={
              dub ? "/api/media/" + dub + "?scope=you" : undefined
            }
          />
        )}
      </div>
      <div className="you-language-controls">
        <label>
          Субтитры
          <select value={sub} onChange={(e) => setSub(e.target.value)}>
            <option value="auto">Автоматические</option>
            {details?.subtitleTracks?.map((t, i) => (
              <option key={i} value={i}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Звук
          <select value={dub} onChange={(e) => setDub(e.target.value)}>
            <option value="">Оригинал</option>
            {details?.audioTracks?.map((t) => (
              <option key={t.uploadId} value={t.uploadId}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        {owned && (
          <button onClick={() => setEditing(!editing)}>Языки видео</button>
        )}
      </div>
      {owned && editing && file && (
        <LanguageEditor
          videoSrc={url}
          value={
            details || {
              category: "Другое",
              segments: [],
              summary: "",
              language: "",
            }
          }
          onChange={setDetails}
          onSave={async (next) => {
            await api("uploads/" + file.id + "/video-details", "POST", next);
            setDetails(next);
            setEditing(false);
          }}
        />
      )}
      {(details?.summary || owned) && (
        <details className="you-ai-summary">
          <summary>TELEJKA AI · Краткий пересказ</summary>
          {details?.summary ? (
            <p>
              <RichText text={details.summary} />
            </p>
          ) : (
            null
          )}
          {owned && file && !details?.summary && (
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  let d = details;
                  if (!d?.segments.length) {
                    d = await processVideo(file.id, "transcribe", d?.category);
                    setDetails(d);
                  }
                  if (d.segments.length)
                    setDetails(await processVideo(file.id, "summary"));
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Обрабатываем звук…" : "Создать автосубтитры и пересказ"}
            </button>
          )}
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function LanguageEditor({
  value,
  onChange,
  onSave,
  onBusy,
  allowAudio = true,
  videoSrc,
  disabled = false,
}: {
  value: VideoDetails;
  onChange: (v: VideoDetails) => void;
  onSave?: (v: VideoDetails) => Promise<void>;
  onBusy?: (busy: boolean) => void;
  allowAudio?: boolean;
  videoSrc?: string;
  disabled?: boolean;
}) {
  const [language, setLanguage] = useState("ru"),
    [label, setLabel] = useState("Русский"),
    [text, setText] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);
  function addSub() {
    try {
      const track: Sub = {
        language: language.trim(),
        label: label.trim(),
        segments: parseSubtitles(text),
      };
      if (!track.language || !track.label)
        throw Error("Укажите язык и название.");
      if ((value.subtitleTracks?.length || 0) >= 8)
        throw Error("Можно добавить до 8 языков.");
      onChange({
        ...value,
        subtitleTracks: [
          ...(value.subtitleTracks || []).filter(
            (t) => t.language !== language,
          ),
          track,
        ],
      });
      setText("");
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <section className="you-language-editor">
      <h3>{allowAudio ? "Дополнительные языки" : "Свои субтитры — необязательно"}</h3>
      <fieldset disabled={disabled || busy}>
        <div className="you-form-row">
          <label>
            Код языка
            <input
              maxLength={30}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              placeholder="ru, en, es"
            />
          </label>
          <label>
            Название языка
            <input
              maxLength={60}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
        </div>
        <SubtitleTimeline src={videoSrc} disabled={disabled || busy}
          value={value.subtitleTracks?.find(t => t.language === language)?.segments || []}
          onChange={segments => onChange({...value, subtitleTracks: [...(value.subtitleTracks || []).filter(t => t.language !== language), {language: language.trim() || 'ru', label: label.trim() || 'Русский', segments}]})} />
        {!!value.segments.length && <button type="button" onClick={() => onChange({...value, subtitleTracks:[...(value.subtitleTracks || []).filter(t => t.language !== language), {language:language.trim() || 'ru',label:label.trim() || 'Русский',segments:value.segments}]})}>Взять автосубтитры для редактирования</button>}
        <label>
          Свои субтитры (SRT / WebVTT)
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={400000}
            placeholder={"00:00:01.000 --> 00:00:04.000\nТекст субтитров"}
          />
        </label>
        <label>
          Или загрузить файл субтитров
          <input
            type="file"
            accept=".srt,.vtt,text/vtt"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 400000) {
                setError("Файл субтитров слишком большой.");
                return;
              }
              setText(await f.text());
            }}
          />
        </label>
        <button
          type="button"
          disabled={!text.trim() || !language.trim() || !label.trim()}
          onClick={addSub}
        >
          Добавить субтитры
        </button>
        {allowAudio && <><label>
          Дополнительная озвучка для выбранного языка (необязательно)
          <input
            type="file"
            accept="audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setBusy(true);
              setError("");
              try {
                if (!language.trim() || !label.trim())
                  throw Error("Укажите язык и название.");
                if ((value.audioTracks?.length || 0) >= 8)
                  throw Error("До 8 аудиодорожек.");
                if (f.size > 25 * 1024 * 1024)
                  throw Error("Дорожка должна быть меньше 25 МБ.");
                const [audio] = await uploadFiles([f]);
                const track: Dub = {
                  language: language.trim(),
                  label: label.trim(),
                  uploadId: audio.id,
                };
                onChange({
                  ...value,
                  audioTracks: [
                    ...(value.audioTracks || []).filter(
                      (t) => t.language !== language,
                    ),
                    track,
                  ],
                });
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        <small>
          Дорожка должна начинаться с того же момента и совпадать по
          длительности с видео.
        </small></>}
        <ul>
          {value.subtitleTracks?.map((t, i) => (
            <li key={"s" + i}>
              Субтитры · {t.label}
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    subtitleTracks: value.subtitleTracks?.filter(
                      (_, j) => i !== j,
                    ),
                  })
                }
                aria-label={"Удалить субтитры " + t.label}
              >
                ×
              </button>
            </li>
          ))}
          {value.audioTracks?.map((t, i) => (
            <li key={t.uploadId}>
              Звук · {t.label}
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    audioTracks: value.audioTracks?.filter((_, j) => i !== j),
                  })
                }
                aria-label={"Удалить дорожку " + t.label}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        {onSave && (
          <button
            type="button"
            onClick={async () => {
              setBusy(true);
              try {
                await onSave(value);
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Сохранить языки
          </button>
        )}
      </fieldset>
      {busy && <p role="status">Сохраняем…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function VideoUpload({
  onClose,
  onPosted,
}: {
  onClose: () => void;
  onPosted: (notice?: string) => void;
}) {
  const [title, setTitle] = useState(""),
    [category, setCategory] =
      useState<(typeof VIDEO_CATEGORIES)[number]>("Другое"),
    [cover, setCover] = useState<File | null>(null),
    [file, setFile] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [automatic, setAutomatic] = useState(false),
    [languagesBusy, setLanguagesBusy] = useState(false),
    [preview, setPreview] = useState(""),
    [languages, setLanguages] = useState<VideoDetails>({
      category: "Другое",
      segments: [],
      summary: "",
      language: "",
    });
  const uploaded = useRef<{
    file: File;
    cover: File | null;
    items: Attachment[];
  } | null>(null);
  useEffect(() => { if (!file) {setPreview(""); return;} const src=URL.createObjectURL(file);setPreview(src);return () => URL.revokeObjectURL(src); }, [file]);
  async function publish(skip = false) {
    if (!file || busy || languagesBusy) return;
    setBusy(true);
    setError("");
    try {
      setStatus("Загружаем файлы…");
      let files =
        uploaded.current?.file === file && uploaded.current.cover === cover
          ? uploaded.current.items
          : null;
      if (!files) {
        files = await uploadFiles(cover ? [file, cover] : [file]);
        uploaded.current = { file, cover, items: files };
      }
      const id = files[0].id;
      let details: VideoDetails = {
        category,
        segments: [],
        summary: "",
        language: "",
      };
      await api("uploads/" + id + "/video-details", "POST", {
        ...details,
        category,
        subtitleTracks: languages.subtitleTracks || [],
        audioTracks: languages.audioTracks || [],
      });
      setStatus("Публикуем видео…");
      await api("posts", "POST", {
        body: title,
        attachmentIds: files.map((f) => f.id),
      });
      let notice = "Видео опубликовано.";
      if (automatic && !skip) {
        try {
          setStatus("Видео опубликовано. Распознаём речь из видео…");
          details = await processVideo(id, "transcribe", category);
          if (details.segments.length) {
            setStatus("Видео опубликовано. TELEJKA AI готовит пересказ…");
            await processVideo(id, "summary");
          }
        } catch (e) {
          notice = "Видео опубликовано с исходным звуком. Автосубтитры или пересказ пока недоступны: " + errorText(e);
        }
      }
      onPosted(notice);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      setStatus("");
    }
  }
  return (
    <form
      className="you-upload"
      onSubmit={(e) => {
        e.preventDefault();
        void publish();
      }}
    >
      <h2>Загрузить видео</h2>
      <label>
        Название и описание
        <input
          required
          disabled={busy}
          maxLength={2000}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        Раздел
        <select
          disabled={busy}
          value={category}
          onChange={(e) => setCategory(e.target.value as typeof category)}
        >
          {VIDEO_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Видео (со своим звуком)
        <input
          required
          disabled={busy}
          type="file"
          accept="video/mp4,video/webm,video/ogg,video/quicktime"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (
              f &&
              f.size > 0 &&
              f.size <= 1073741824 &&
              f.type.startsWith("video/")
            ) {
              setFile(f);
              setError("");
            } else {
              setFile(null);
              setError("Выберите видео. Доступное хранилище аккаунта — 1 ГБ.");
            }
          }}
        />
      </label>
      <small>Звук берётся из самого видео. Загружать отдельную озвучку не нужно.</small>
      <label>
        Обложка
        <input
          disabled={busy}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (
              !["image/jpeg", "image/png", "image/webp"].includes(f.type) ||
              f.size > 5 * 1024 * 1024
            ) {
              setError("Обложка: JPG, PNG или WebP до 5 МБ.");
              return;
            }
            setCover(f);
            setError("");
          }}
        />
      </label>
      {cover && (
        <button type="button" disabled={busy} onClick={() => setCover(null)}>
          Убрать обложку: {cover.name}
        </button>
      )}
      <label className="you-auto-option">
        <input
          type="checkbox"
          checked={automatic}
          disabled={busy}
          onChange={(e) => setAutomatic(e.target.checked)}
        />
        Создать автосубтитры и пересказ с TELEJKA AI
      </label>
      {automatic && (
        <small>
          Для распознавания звуковая дорожка обрабатывается в облаке.
        </small>
      )}
      <details>
        <summary>Свои субтитры (необязательно)</summary>
        <LanguageEditor
          allowAudio={false}
          videoSrc={preview}
          value={languages}
          onChange={setLanguages}
          onBusy={setLanguagesBusy}
          disabled={busy}
        />
      </details>
      {status && <p role="status">{status}</p>}
      {error && (
        <>
          <p role="alert">{error}</p>
          {automatic && (
            <button
              type="button"
              disabled={busy || languagesBusy || !title.trim()}
              onClick={() => void publish(true)}
            >
              Опубликовать без автоматической обработки
            </button>
          )}
        </>
      )}
      <div className="you-form-row">
        <button disabled={busy || languagesBusy || !file || !title.trim()}>
          {busy ? "Обработка…" : "Опубликовать"}
        </button>
        <button type="button" disabled={busy} onClick={onClose}>
          Отмена
        </button>
      </div>
    </form>
  );
}
