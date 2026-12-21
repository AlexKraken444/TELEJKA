"use client";
import { LegalLinks, RegistrationAgreement } from "./legal-links";

import { useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Camera,
  Eye,
  EyeOff,
  MessageCircle,
  Heart,
  Sparkles,
} from "lucide-react";
import { api, Avatar, Logo, errorText, readAvatar } from "./shared";
import { ThemeToggle } from "./preferences";
export function AuthScreen() {
  const [login, setLogin] = useState(false),
    [name, setName] = useState(""),
    [handle,setHandle]=useState(""),
    [acceptedTerms,setAcceptedTerms]=useState(false),
    [password, setPassword] = useState(""),
    [bio, setBio] = useState(""),
    [avatar, setAvatar] = useState<string | null>(null),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`auth/${login ? "login" : "register"}`, "POST", {
        name, handle, ...(!login ? {acceptedTerms,legalVersion:"1.1"} : {}),
        password,
        bio,
        avatar,
      });
      window.location.assign("/feed");
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <section className="auth-form-side">
        <div className="auth-brand">
          <Logo />
          <ThemeToggle />
        </div>
        <div className="auth-top">
          {login ? "Ещё не с нами?" : "Уже есть аккаунт?"}{" "}
          <button
            className="text-button"
            onClick={() => {
              setAcceptedTerms(false);setLogin(!login);
              setError("");
            }}
          >
            {login ? "Создать аккаунт" : "Войти"} <ArrowUpRight size={14} />
          </button>
        </div>
        <div className="auth-form-wrap">
          <h2>{login ? "Вход" : "Регистрация"}</h2>
          <form onSubmit={submit}>
            {!login && (
              <div className="avatar-field">
                <label className="upload-avatar">
                  <Avatar
                    user={{ name: name || "Т", avatar, color: "var(--green)" }}
                    size={64}
                  />
                  <span className="camera-badge">
                    <Camera size={13} />
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Загрузить аватар"
                    onChange={async (e) => {
                      try {
                        if (e.target.files?.[0])
                          setAvatar(await readAvatar(e.target.files[0]));
                      } catch (e) {
                        setError(errorText(e));
                      }
                    }}
                  />
                </label>
                <div>
                  <strong>Аватар</strong>
                  <p>Необязательно</p>
                  {avatar && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setAvatar(null)}
                    >
                      Удалить фото
                    </button>
                  )}
                </div>
              </div>
            )}
            <label className="field-label">
              Имя пользователя
              <input
                autoComplete="username"
                placeholder="Как тебя зовут?"
                minLength={2}
                maxLength={32}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {!login&&<label className="field-label">Ник для упоминаний<input required aria-label="Ник для упоминаний" placeholder="@ник без пробелов" autoCapitalize="none" autoComplete="off" spellCheck={false} minLength={2} maxLength={33} value={handle} onChange={e=>setHandle(e.target.value)}/></label>}
            <label className="field-label">
              Пароль
              <div className="password-wrap">
                <input
                  type={show ? "text" : "password"}
                  autoComplete={login ? "current-password" : "new-password"}
                  placeholder="Не менее 8 символов"
                  minLength={8}
                  maxLength={72}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-pressed={show}
                  title={show ? "Скрыть пароль" : "Показать пароль"}
                  aria-label={show ? "Скрыть пароль" : "Показать пароль"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <Eye size={18} /> : <EyeOff size={18} />}
                </button>
              </div>
            </label>
            {!login && (
              <label className="field-label">
                О себе <span>необязательно</span>
                <textarea
                  placeholder="Пара слов о тебе и том, что любишь"
                  rows={2}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </label>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {!login ? <RegistrationAgreement checked={acceptedTerms} onChange={setAcceptedTerms}/> : <LegalLinks/>}
            <button className="primary auth-submit" disabled={busy || (!login && !acceptedTerms)}>
              {busy
                ? "Секунду…"
                : login
                  ? "Войти в TELEJKA"
                  : "Создать аккаунт"}
              <ArrowRight size={18} />
            </button>
            <p className="auth-note">
              {login
                ? "Вход сохраняется на этом устройстве."
                : "Вход сохраняется на этом устройстве."}
            </p>
          </form>

        </div>
      </section>
    </main>
  );
}
