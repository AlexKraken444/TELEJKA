"use client";
import { useEffect, useState } from "react";
import { api, Avatar, errorText, readAvatar } from "./shared";
import type { User } from "@/lib/types";
type Channel = {
  id: string;
  name: string;
  description: string;
  avatar: string | null;
  color: string;
  subscribers: number;
  subscribed: boolean;
  videos: number;
};
export function YouChannel({
  owner,
  userId,
  compact = false,
}: {
  owner: User;
  userId: string;
  compact?: boolean;
}) {
  const [channel, setChannel] = useState<Channel | null>(null),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    void api<Channel>("you-channels/" + owner.id)
      .then((c) => {
        if (alive) setChannel(c);
      })
      .catch((e) => {
        if (alive) setError(errorText(e));
      });
    return () => {
      alive = false;
    };
  }, [owner.id]);
  if (!channel)
    return error ? <p role="alert">{error}</p> : <p>Загружаем канал…</p>;
  return (
    <section
      className={"you-channel" + (compact ? " compact" : "")}
      style={{ "--channel-color": channel.color } as React.CSSProperties}
    >
      {!compact && <div className="you-channel-banner" />}
      <div className="you-channel-identity">
        <Avatar user={channel} size={compact ? 40 : 76} />
        <div>
          <h2>{channel.name}</h2>
          <small>
            {channel.subscribers} подписчиков · {channel.videos} видео
          </small>
        </div>
        {owner.id !== userId ? (
          <button
            disabled={busy}
            aria-pressed={channel.subscribed}
            onClick={async () => {
              setBusy(true);
              try {
                setChannel(
                  await api<Channel>(
                    "you-channels/" + owner.id + "/subscribe",
                    channel.subscribed ? "DELETE" : "POST",
                  ),
                );
                window.dispatchEvent(new Event("you-subscriptions-changed"));
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {channel.subscribed ? "Вы подписаны" : "Подписаться"}
          </button>
        ) : (
          <button onClick={() => setEditing(!editing)}>Настроить канал</button>
        )}
      </div>
      {!compact && (
        <>
          <p>{channel.description}</p>
          <small>
            Канал ·{" "}
            <a href={"/youtelejka?channel=" + owner.id}>Постоянная ссылка</a>
          </small>
        </>
      )}
      {editing && (
        <form
          className="you-channel-edit"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              setChannel(
                await api<Channel>("you-channels/" + owner.id, "POST", channel),
              );
              setEditing(false);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Название канала
            <input
              required
              maxLength={80}
              value={channel.name}
              onChange={(e) => setChannel({ ...channel, name: e.target.value })}
            />
          </label>
          <label>
            Описание
            <textarea
              maxLength={2000}
              value={channel.description}
              onChange={(e) =>
                setChannel({ ...channel, description: e.target.value })
              }
            />
          </label>
          <label>
            Аватар
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f)
                  try {
                    setChannel({ ...channel, avatar: await readAvatar(f) });
                  } catch (err) {
                    setError(errorText(err));
                  }
              }}
            />
          </label>
          <label>
            Цвет обложки
            <input
              type="color"
              value={channel.color}
              onChange={(e) =>
                setChannel({ ...channel, color: e.target.value })
              }
            />
          </label>
          <button disabled={busy}>Сохранить канал</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function YouSubscriptions({ onOpen }: { onOpen: (u: User) => void }) {
  const [rows, setRows] = useState<User[]>([]);
  useEffect(() => {
    let live = true;
    const load = () =>
      void api<User[]>("you-channels")
        .then((x) => {
          if (live) setRows(x);
        })
        .catch(() => {});
    load();
    window.addEventListener("you-subscriptions-changed", load);
    return () => {
      live = false;
      window.removeEventListener("you-subscriptions-changed", load);
    };
  }, []);
  return (
    <div className="you-subscriptions">
      <small>Подписки на каналы</small>
      {rows.map((u) => (
        <button key={u.id} onClick={() => onOpen(u)}>
          <Avatar user={u} size={24} />
          <span>{u.name}</span>
        </button>
      ))}
      {!rows.length && <small>Пока нет подписок</small>}
    </div>
  );
}
