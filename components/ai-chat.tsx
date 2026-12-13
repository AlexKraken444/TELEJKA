"use client";
import { useEffect, useRef, useState } from "react";
import { askAI, stopAI, type AiMessage } from "@/lib/local-ai";
import { RichText } from "./rich-text";
import { Voice } from "./ai-voice";
import { ImagePlus, AudioLines, Send, Square, X } from "lucide-react";
import "./ai-chat.css";
async function resize(file: File) {
  if (
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml" ||
    file.size > 25 * 1024 * 1024
  )
    throw Error("Выберите фото размером до 25 МБ.");
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(
      1,
      1600 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.85);
    return data.length > 2700000 ? canvas.toDataURL("image/jpeg", 0.6) : data;
  } finally {
    URL.revokeObjectURL(src);
  }
}
type Entry = {
  image?: string;
  role: "user" | "assistant";
  content: string;
  time: string;
};
export function AIChat({
  userId,
  onBack,
}: {
  userId: string;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<Entry[]>([]),
    [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState("");
  const [photo, attach] = useState(""),
    [voice, talk] = useState(false),
    [loading, load] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  async function select(file: File) {
    load(true);
    setError("");
    try {
      attach(await resize(file));
    } catch {
      setError("Не удалось открыть фото. Выберите JPG, PNG или WebP до 25 МБ.");
    } finally {
      load(false);
    }
  }
  const alive = useRef(true),
    bottom = useRef<HTMLDivElement>(null),
    pending = useRef(false);
  const key = "telejka-cloud-ai-history:" + userId;
  useEffect(() => {
    alive.current = true;
    try {
      const stored = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(stored))
        setMessages(
          stored
            .filter(
              (m) =>
                ["user", "assistant"].includes(m?.role) &&
                typeof m.content === "string" &&
                typeof m.time === "string",
            )
            .slice(-60),
        );
    } catch {}
    return () => {
      alive.current = false;
      if (pending.current) stopAI();
    };
  }, [key]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages, status]);
  function save(rows: Entry[]) {
    setMessages(rows);
    try {
      localStorage.setItem(
        key,
        JSON.stringify(
          rows
            .slice(-60)
            .map(({ role, content, time }) => ({ role, content, time })),
        ),
      );
    } catch {
      setError("Память браузера заполнена — история не сохранена.");
    }
  }
  async function send(spoken?: string) {
    if (pending.current || loading || (!spoken && !body.trim() && !photo))
      return;
    const content =
        spoken ||
        body.trim() ||
        "Что изображено на фото? Опиши основные детали.",
      rows = [
        ...messages.slice(-59),
        {
          image: photo || undefined,
          role: "user" as const,
          content,
          time: new Date().toISOString(),
        },
      ];
    save(rows);
    if (!spoken) setBody("");
    attach("");
    setBusy(true);
    pending.current = true;
    setError("");
    setStatus("Отправляем запрос…");
    try {
      const context: AiMessage[] = [];
      let size = 0;
      for (const m of rows.slice(-24).reverse()) {
        if (size + m.content.length > 6000) break;
        context.unshift({ role: m.role, content: m.content });
        size += m.content.length;
      }
      const answer = await askAI(
        [
          {
            role: "system",
            content:
              "Ты TELEJKA AI, дружелюбный помощник. Отвечай по-русски, кратко и понятно. Не выдумывай факты. У тебя нет доступа к интернету и чужим перепискам.",
          },
          ...context,
        ],
        (value) => {
          if (alive.current) setStatus(value);
        },
        "chat",
        { voice: !!spoken, image: photo || undefined },
      );
      if (alive.current)
        save([
          ...rows,
          {
            role: "assistant",
            content: answer,
            time: new Date().toISOString(),
          },
        ]);
      return answer;
    } catch (e) {
      if (alive.current) {
        setError((e as Error).message);
        save(messages);
        attach(photo);
        if (!spoken) setBody(body);
      }
    } finally {
      pending.current = false;
      if (alive.current) {
        setBusy(false);
        setStatus("");
      }
    }
  }
  return (
    <>
      <header className="conversation-heading">
        <button type="button" onClick={onBack} aria-label="К списку чатов">
          ←
        </button>
        <span className="ai-avatar">AI</span>
        <div>
          <strong>TELEJKA AI</strong>
          <small>Облачный помощник</small>
        </div>
      </header>
      <div className="messages ai-messages">
        <section className="ai-intro">
          <p>Вижу свежие посты. Спросите, что обсуждали за неделю или о чём пишет @автор.</p>
          <p>
            Текст, фото, голосовые фразы и выборка из ленты обрабатываются в облаке. В браузере
            сохраняется только текст. ИИ может ошибаться.
          </p>
        </section>
        {messages.map((m, i) => (
          <div
            key={i}
            className={"message " + (m.role === "user" ? "own" : "")}
          >
            <strong>{m.role === "assistant" ? "TELEJKA AI" : "Вы"}</strong>
            {m.image && (
              <img className="ai-photo" src={m.image} alt="Отправленное фото" />
            )}
            <p>
              <RichText text={m.content} />
            </p>
            <time>
              {new Date(m.time).toLocaleTimeString("ru", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          </div>
        ))}
        {busy && <p role="status">{status}</p>}
        <div ref={bottom} />
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {voice ? (
        <Voice
          ask={send}
          close={(reason) => {
            talk(false);
            if (reason) setError(reason);
          }}
        />
      ) : (
        <form
          className="message-form ai-compose"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {photo && (
            <div className="ai-preview">
              <img src={photo} alt="Фото для анализа" />
              <button
                type="button"
                aria-label="Убрать фото"
                onClick={() => attach("")}
              >
                <X />
              </button>
            </div>
          )}
          <input
            hidden
            ref={picker}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void select(f);
            }}
          />
          <button
            type="button"
            aria-label="Прикрепить фото"
            title="Прикрепить фото"
            disabled={busy || loading}
            onClick={() => picker.current?.click()}
          >
            <ImagePlus />
          </button>
          <textarea
            aria-label="Сообщение TELEJKA AI"
            placeholder={
              loading ? "Обработка…" : photo ? "Вопрос о фото…" : "Сообщение…"
            }
            value={body}
            maxLength={2000}
            disabled={busy}
            onPaste={(e) => {
              const f = e.clipboardData.files[0];
              if (f?.type.startsWith("image/") && !loading) {
                e.preventDefault();
                void select(f);
              }
            }}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send();
              }
            }}
          />
          {busy ? (
            <button type="button" aria-label="Остановить" onClick={stopAI}>
              <Square />
            </button>
          ) : (
            <>
              <button
                type="button"
                aria-label="Голосовой режим"
                title="Голосовой режим"
                disabled={loading}
                onClick={() => {
                  setError("");
                  talk(true);
                }}
              >
                <AudioLines />
              </button>
              {(body.trim() || photo) && (
                <button type="submit" aria-label="Отправить" disabled={loading}>
                  <Send />
                </button>
              )}
            </>
          )}
        </form>
      )}
    </>
  );
}
