"use client";
import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import type { User } from "@/lib/types";
import { encryptMessage, type PublicDevice } from "@/lib/crypto-chat";
import { api, errorText } from "./shared";
import { registerDevice } from "./preferences";
import { uploadFiles } from "./media";
import { RoundRecorder } from "./round-recorder";

export function VerificationRequest({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function submit(file: File) {
    setBusy(true);
    setError("");
    try {
      const recipient = await api<{ id: string }>("verification-recipient");
      const chat = await api<{ id: string }>("chats", "POST", {
        userIds: [recipient.id],
        isGroup: false,
      });
      await registerDevice(user.id);
      const devices = await api<PublicDevice[]>(`chats/${chat.id}/keys`);
      const ids = [user.id, recipient.id];
      if (
        ids.some((id) => !devices.some((d) => d.user_id === id)) ||
        devices.some((d) => !ids.includes(d.user_id))
      )
        throw Error(
          "Не удалось подтвердить участников личного чата. Видео не отправлено.",
        );
      const pin = "telejka-peers:" + user.id + ":" + chat.id;
      const previous = localStorage.getItem(pin);
      const value = devices
        .map((d) => d.id + ":" + d.public_key.n)
        .sort()
        .join("|");
      if (previous && previous !== value)
        throw Error(
          "Устройства изменились. Подтверди их в личном чате с Александр Пугин 2 и повтори запись.",
        );
      if (!previous) localStorage.setItem(pin, value);
      const attachments = await uploadFiles([file], chat.id);
      const envelope = await encryptMessage(
        chat.id,
        { body: "Заявка на верификацию аккаунта", attachments },
        devices,
      );
      await api(`chats/${chat.id}/messages`, "POST", {
        envelope,
        clientId: crypto.randomUUID(),
        attachmentIds: attachments.map((a) => a.id),
      });
      setSent(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      style={{
        display: "grid",
        gap: 12,
        marginBottom: 20,
        justifyItems: "start",
      }}
      aria-live="polite"
    >
      {sent ? (
        <p>
          Видео отправлено в личный чат с «Александр Пугин 2». Заявка ждёт
          проверки.
        </p>
      ) : (
        <>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <BadgeCheck size={18} /> Верифицировать аккаунт
          </button>
          {open && (
            <>
              <p>
                Запиши видео со звуком. Когда нажмёшь квадрат или пройдёт
                минута, запись автоматически уйдёт в личные сообщения
                администратору «Александр Пугин 2». Крестик отменяет запись. Не
                показывай документы и пароли.
              </p>
              {busy ? (
                <span>Отправляем видео…</span>
              ) : (
                <RoundRecorder verification disabled={busy} onFile={submit} />
              )}
              {error && <span role="alert">{error}</span>}
            </>
          )}
        </>
      )}
    </section>
  );
}
