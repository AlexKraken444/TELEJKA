"use client";
import { LegalLinks, RegistrationAgreement } from "./legal-links";
import { YouChannel, YouSubscriptions } from "./you-channel";
import { YouPlayer, VideoUpload } from "./you-video-features";
import { VIDEO_CATEGORIES } from "@/lib/video-details";
import { TelejkaPlayer } from "./telejka-player";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Play,
  Search,
  Upload,
  Home,
  UserRound,
  ArrowLeft,
  ThumbsUp,
  LogOut,
  History,
  Clock,
  Menu,
  Trash2,
} from "lucide-react";
import type { Post, User } from "@/lib/types";
import { api, Avatar, UserName, errorText, time } from "./shared";
import { uploadFiles, loadAttachment, type Attachment } from "./media";
import { VideoComments } from "./video-feed";
import { useVideoAmbient } from "./use-video-ambient";
export function YouTelejka() {
  const [uploadNotice, setUploadNotice] = useState("");
  const [user, setUser] = useState<User | null>(null),
    [checking, setChecking] = useState(true),
    [error, setError] = useState(""),
    [posts, setPosts] = useState<Post[]>([]),
    [selected, setSelected] = useState<Post | null>(null),
    [linkedFile, setLinkedFile] = useState<string | null>(null),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [mine, setMine] = useState(false),
    [author, setAuthor] = useState<User | null>(null),
    [more, setMore] = useState(true),
    [busy, setBusy] = useState(false),
    [upload, setUpload] = useState(false);
  const [category, setCategory] = useState("");
  const [section, setSection] = useState<
      "home" | "history" | "later" | "liked"
    >("home"),
    [sidebar, setSidebar] = useState(true),
    [library, setLibrary] = useState<{
      history: string[];
      later: string[];
      liked: string[];
    }>({ history: [], later: [], liked: [] }),
    [libraryReady, setLibraryReady] = useState(false);
  useEffect(() => {
    setLibraryReady(false);
    setLibrary({ history: [], later: [], liked: [] });
    if (!user) return;
    try {
      const data = JSON.parse(
        localStorage.getItem("you-library:" + user.id) || "{}",
      );
      const clean = (v: unknown) =>
        Array.isArray(v)
          ? v
              .filter(
                (id): id is string =>
                  typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id),
              )
              .slice(0, 200)
          : [];
      setLibrary({
        history: clean(data.history),
        later: clean(data.later),
        liked: clean(data.liked),
      });
    } catch {}
    setLibraryReady(true);
  }, [user?.id]);
  function remember(
    kind: "history" | "later" | "liked",
    id: string,
    remove = false,
  ) {
    setLibrary((old) => {
      const next = {
        ...old,
        [kind]: remove
          ? old[kind].filter((x) => x !== id)
          : [id, ...old[kind].filter((x) => x !== id)].slice(0, 200),
      };
      try {
        localStorage.setItem("you-library:" + user!.id, JSON.stringify(next));
      } catch {
        setError("Не удалось сохранить список в браузере.");
      }
      return next;
    });
  }
  function navigate(next: typeof section) {
    setPosts([]);
    setError("");
    setSection(next);
    setSelected(null);
    setAuthor(null);
    setMine(false);
    setSearch("");
    setQuery("");
    history.replaceState(null, "", "/youtelejka");
  }
  const libraryOffset = useRef(0);
  const loading = useRef(false),
    generation = useRef(0);
  async function session() {
    try {
      const u = await api<User>("me");
      setUser(u);
    } catch {
      setUser(null);
    } finally {
      setChecking(false);
    }
  }
  useEffect(() => {
    setSidebar(!window.matchMedia("(max-width:650px)").matches);
    void session();
  }, []);
  async function load(offset = 0) {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    const gen = generation.current;
    try {
      let rows: Post[];
      let hasMore = false;
      if (section === "home") {
        rows = await api<Post[]>(
          "posts?videos=true&offset=" +
            offset +
            "&mine=" +
            mine +
            "&category=" +
            encodeURIComponent(category) +
            "&q=" +
            encodeURIComponent(search) +
            (author ? "&author=" + author.id : ""),
        );
        hasMore = rows.length === 20;
      } else {
        const ids = library[section].slice(offset, offset + 20);
        const results = await Promise.allSettled(
          ids.map((id) => api<Post>("posts/" + id)),
        );
        rows = results.flatMap((r) =>
          r.status === "fulfilled" &&
          r.value.attachments?.some((a) => a.mime.startsWith("video/"))
            ? [r.value]
            : [],
        );
        hasMore = library[section].length > offset + 20;
        libraryOffset.current = offset + 20;
        if (results.some((r) => r.status === "rejected"))
          setError("Некоторые видео недоступны или были удалены.");
      }
      if (gen === generation.current) {
        setPosts((old) => (offset ? [...old, ...rows] : rows));
        setMore(hasMore);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      loading.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!user || !libraryReady) return;
    const gen = ++generation.current;
    const timer = setInterval(() => {
      if (!loading.current) {
        clearInterval(timer);
        if (gen === generation.current) void load();
      }
    }, 50);
    return () => clearInterval(timer);
  }, [user?.id, mine, search, author?.id, section, libraryReady, category]);
  useEffect(() => {
    if (!user || !libraryReady) return;
    const channelId = new URLSearchParams(location.search).get("channel");
    if (channelId)
      void api<User>("users/" + encodeURIComponent(channelId))
        .then(setAuthor)
        .catch((e) => setError(errorText(e)));
    const params = new URLSearchParams(location.search);
    const id = params.get("v");
    if (id)
      void api<Post>("posts/" + encodeURIComponent(id))
        .then((post) => {
          setLinkedFile(params.get("file"));
          setSelected(post);
          remember("history", post.id);
        })
        .catch((e) => setError(errorText(e)));
  }, [user?.id, libraryReady]);
  function watch(post: Post) {
    setLinkedFile(null);
    remember("history", post.id);
    setSelected(post);
    history.replaceState(null, "", "/youtelejka?v=" + post.id);
    window.scrollTo(0, 0);
  }
  function home() {
    setCategory("");
    setSection("home");
    setSelected(null);
    setAuthor(null);
    setMine(false);
    setSearch("");
    setQuery("");
    history.replaceState(null, "", "/youtelejka");
  }
  if (checking)
    return (
      <main className="you-app">
        <p>Загружаем YouTelejka…</p>
      </main>
    );
  if (!user) return <YouAuth onLogin={session} />;
  return (
    <div className={"you-app" + (sidebar ? "" : " you-sidebar-collapsed")}>
      <header className="you-header">
        <button
          aria-label="Показать или скрыть меню"
          aria-expanded={sidebar}
          onClick={() => setSidebar(!sidebar)}
        >
          <Menu />
        </button>
        <button className="you-brand" onClick={home}>
          <span>
            <Play fill="white" size={22} />
          </span>
          YouTelejka
        </button>
        <form
          className="you-search"
          onSubmit={(e) => {
            e.preventDefault();
            setSection("home");
            setSelected(null);
            setMine(false);
            setAuthor(null);
            setSearch(query);
            history.replaceState(null, "", "/youtelejka");
          }}
        >
          <input
            aria-label="Поиск видео"
            placeholder="Введите запрос"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button aria-label="Найти">
            <Search size={21} />
          </button>
        </form>
        <button className="you-fav" aria-label="Понравившиеся" onClick={()=>navigate("liked")}><ThumbsUp size={19}/></button><button aria-label="Загрузить видео" title="Загрузить видео" onClick={() => setUpload(!upload)}>
          <Upload size={19} />
          <span>Создать</span>
        </button>
        <button
          title="Мои видео"
          onClick={() => {
            setSection("home");
            setSelected(null);
            setAuthor(null);
            setMine(true);
          }}
        >
          <Avatar user={user} size={34} />
        </button>
      <button className="you-exit" aria-label="Выйти из YouTelejka" onClick={async()=>{try{await api("auth/logout","POST");location.reload()}catch(e){setError(errorText(e))}}}><LogOut size={18}/></button></header>
      <aside className="you-sidebar">
        <button
          aria-current={
            section === "home" && !mine && !author ? "page" : undefined
          }
          onClick={home}
        >
          <Home />
          Главная
        </button>
        <a href="/feed?view=videos">Короткие видео ↗</a>
        <hr />
        <button
          aria-current={section === "history" ? "page" : undefined}
          onClick={() => navigate("history")}
        >
          <History />
          История
        </button>
        <button
          aria-current={section === "later" ? "page" : undefined}
          onClick={() => navigate("later")}
        >
          <Clock />
          Смотреть позже
        </button>
        <button
          aria-current={section === "liked" ? "page" : undefined}
          onClick={() => navigate("liked")}
        >
          <ThumbsUp />
          Понравившиеся
        </button>
        <hr />
        <button
          onClick={() => {
            setSection("home");
            setSelected(null);
            setAuthor(null);
            setMine(true);
          }}
        >
          <UserRound />
          Мой канал
        </button>
        <YouSubscriptions
          onOpen={(u) => {
            setSection("home");
            setMine(false);
            setSelected(null);
            setSearch("");
            setQuery("");
            setCategory("");
            setSidebar(!window.matchMedia("(max-width:650px)").matches);
            setAuthor(u);
            history.replaceState(null, "", "/youtelejka?channel=" + u.id);
          }}
        />
        <a href="/feed" target="_blank" rel="noopener">
          Открыть TELEJKA ↗
        </a>
        <button
          onClick={async () => {
            try {
              await api("auth/logout", "POST");
              setUser(null);
              setPosts([]);
              setSelected(null);
            } catch (e) {
              setError(errorText(e));
            }
          }}
        >
          <LogOut />
          Сменить аккаунт
        </button>
      </aside>
      <main className="you-main">
        {error && (
          <p role="alert">
            {error}
            <button
              onClick={() => {
                setError("");
                void load();
              }}
            >
              Повторить
            </button>
          </p>
        )}
        {upload && (
          <VideoUpload
            onClose={() => setUpload(false)}
            onPosted={(notice) => {
              setUpload(false);
              home();
              void load();
              setUploadNotice(notice || "Видео опубликовано.");
            }}
          />
        )}
        {uploadNotice && <p role="status">{uploadNotice}<button type="button" aria-label="Закрыть уведомление" onClick={() => setUploadNotice("")}>×</button></p>}
        {selected ? (
          <>
            <button
              onClick={() => {
                setSelected(null);
                history.replaceState(null, "", "/youtelejka");
                void load();
              }}
            >
              <ArrowLeft size={18} />К видео
            </button>
            <div className="you-watch">
              <section>
                <YouPlayer
                  key={selected.id + (linkedFile ?? "")}
                  file={
                    selected.attachments?.find(f => f.id === linkedFile && f.mime.startsWith("video/")) ??
                    selected.attachments?.find(f => f.mime.startsWith("video/"))
                  }
                  cover={selected.attachments?.find((f) =>
                    f.mime.startsWith("image/"),
                  )}
                />
                <h1>{selected.body || "Видео без названия"}</h1>
                <div className="you-watch-author">
                  <button
                    onClick={() => {
                      setSection("home");
                      setMine(false);
                      setAuthor(selected.author);
                      setSelected(null);
                    }}
                  >
                    <Avatar user={selected.author} />
                    <UserName user={selected.author} />
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await api("posts/" + selected.id + "/like", "POST", {
                          liked: !selected.liked,
                        });
                        remember("liked", selected.id, selected.liked);
                        setPosts((old) =>
                          old.map((p) =>
                            p.id === selected.id
                              ? {
                                  ...p,
                                  liked: !selected.liked,
                                  likes: Math.max(
                                    0,
                                    p.likes + (selected.liked ? -1 : 1),
                                  ),
                                }
                              : p,
                          ),
                        );
                        setSelected({
                          ...selected,
                          liked: !selected.liked,
                          likes: Math.max(
                            0,
                            (selected.likes || 0) + (selected.liked ? -1 : 1),
                          ),
                        });
                      } catch (e) {
                        setError(errorText(e));
                      }
                    }}
                  >
                    <ThumbsUp fill={selected.liked ? "currentColor" : "none"} />
                    {selected.likes || 0}
                  </button>
                  <button
                    aria-pressed={library.later.includes(selected.id)}
                    onClick={() =>
                      remember(
                        "later",
                        selected.id,
                        library.later.includes(selected.id),
                      )
                    }
                  >
                    <Clock />
                    {library.later.includes(selected.id)
                      ? "Сохранено"
                      : "Смотреть позже"}
                  </button>
                  <button
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(location.href)
                        .catch(() => setError("Не удалось скопировать ссылку."))
                    }
                  >
                    Поделиться
                  </button>
                </div>
                <YouChannel
                  key={selected.author.id}
                  owner={selected.author}
                  userId={user.id}
                  compact
                />
                <p className="you-description">
                  {time(selected.created_at)} · Опубликовано в TELEJKA
                </p>
                <VideoComments
                  key={selected.id}
                  post={selected}
                  user={user}
                  onClose={() => setSelected(null)}
                  onCount={(delta) =>
                    setSelected((p) =>
                      p
                        ? {
                            ...p,
                            comments: Math.max(0, (p.comments || 0) + delta),
                          }
                        : null,
                    )
                  }
                />
              </section>
              <aside>
                <h2>Ещё видео</h2>
                {posts
                  .filter((p) => p.id !== selected.id)
                  .slice(0, 8)
                  .map((p) => (
                    <VideoCard key={p.id} post={p} onClick={() => watch(p)} />
                  ))}
              </aside>
            </div>
          </>
        ) : (
          <>
            <div className="you-heading">
              <h1>
                {section === "history"
                  ? "История просмотров"
                  : section === "later"
                    ? "Смотреть позже"
                    : section === "liked"
                      ? "Понравившиеся"
                      : author
                        ? author.name
                        : mine
                          ? "Мой канал"
                          : search
                            ? "Результаты поиска"
                            : "Для вас"}
              </h1>
              <button disabled={busy} onClick={() => void load()}>
                Обновить
              </button>
            </div>
            {section !== "home" && (
              <p className="you-library-note">
                Список хранится в этом браузере для вашего аккаунта.
                {section === "liked"
                  ? " Здесь появляются видео, которым вы поставили лайк в YouTelejka."
                  : ""}
                {section === "history" && (
                  <button
                    onClick={() => {
                      const next = { ...library, history: [] };
                      setLibrary(next);
                      setPosts([]);
                      setMore(false);
                      try {
                        localStorage.setItem(
                          "you-library:" + user.id,
                          JSON.stringify(next),
                        );
                      } catch {
                        setError("Не удалось сохранить изменения.");
                      }
                    }}
                  >
                    <Trash2 size={16} />
                    Очистить историю
                  </button>
                )}
              </p>
            )}
            {section === "home" && !mine && !author && (
              <nav className="you-categories" aria-label="Темы видео">
                <select className="you-category-select" aria-label="Категория видео" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Все темы</option>
                  {VIDEO_CATEGORIES.map((topic) => <option key={topic} value={topic}>{topic}</option>)}
                </select>
                {["Все", ...VIDEO_CATEGORIES].map((topic) => (
                  <button
                    key={topic}
                    aria-pressed={category === (topic === "Все" ? "" : topic)}
                    onClick={() => {
                      const value = topic === "Все" ? "" : topic;
                      setCategory(value);
                    }}
                  >
                    {topic}
                  </button>
                ))}
              </nav>
            )}
            {(author || mine) && (
              <YouChannel
                key={(author || user).id}
                owner={author || user}
                userId={user.id}
              />
            )}
            <div className="you-grid">
              {posts.map((p) => (
                <div key={p.id}>
                  <VideoCard post={p} onClick={() => watch(p)} />
                  <button
                    className="you-save-video"
                    title={library.later.includes(p.id) ? "Убрать из сохранённых" : "Смотреть позже"}
                    aria-pressed={library.later.includes(p.id)}
                    onClick={() => {
                      const remove = library.later.includes(p.id);
                      remember("later", p.id, remove);
                      if (section === "later" && remove)
                        setPosts((old) => old.filter((row) => row.id !== p.id));
                    }}
                  >
                    <Clock size={16} />
                    <span className="sr-only">{library.later.includes(p.id)
                      ? "Убрать из сохранённых"
                      : "Смотреть позже"}</span>
                  </button>
                </div>
              ))}
            </div>
            {!busy && !posts.length && (
              <p>
                {section === "home"
                  ? "Видео не найдены. Попробуйте другой запрос или загрузите своё видео."
                  : "В этом списке пока нет доступных видео."}
              </p>
            )}
            {more && (
              <button
                disabled={busy}
                onClick={() =>
                  void load(
                    section === "home" ? posts.length : libraryOffset.current,
                  )
                }
              >
                {busy ? "Загрузка…" : "Показать ещё"}
              </button>
            )}
          </>
        )}
      </main>
    </div>
  );
}
function VideoCard({ post, onClick }: { post: Post; onClick: () => void }) {
  const file = post.attachments?.find((f) => f.mime.startsWith("video/"));
  const coverFile = post.attachments?.find((f) => f.mime.startsWith("image/"));
  const cover = useCover(coverFile);
  const [url, setUrl] = useState(""),
    [visible, setVisible] = useState(false),
    [active, setActive] = useState(false),
    [failed, setFailed] = useState(false),
    [duration, setDuration] = useState(0);
  const card = useRef<HTMLButtonElement>(null),
    video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const needed = visible && (!coverFile || active);
  useEffect(() => {
    setFailed(false);
    setUrl(needed && file ? "/api/media/" + file.id + "?scope=you" : "");
  }, [needed, file?.id]);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (active && visible) void el.play().catch(() => {});
    else el.pause();
  }, [active, visible, url]);
  return (
    <button
      ref={card}
      className="you-card"
      onClick={onClick}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
    >
      <div className="you-thumbnail">
        {url ? (
          <video
            ref={video}
            src={url}
            poster={cover || undefined}
            muted
            playsInline
            loop
            preload="metadata"
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onLoadedData={(e) => {
              if (!active)
                e.currentTarget.currentTime = Math.min(
                  0.1,
                  e.currentTarget.duration || 0,
                );
            }}
            onError={() => setFailed(true)}
          />
        ) : cover ? (
          <img src={cover} alt={post.body || "Обложка видео"} />
        ) : (
          <>
            <Play size={44} />
            <span>
              {failed
                ? "Открыть видео"
                : visible
                  ? "Загружаем превью…"
                  : post.body.slice(0, 55) || file?.name}
            </span>
          </>
        )}
        {Number.isFinite(duration) && duration > 0 && (
          <small className="you-duration">
            {Math.floor(duration / 60)}:
            {String(Math.floor(duration % 60)).padStart(2, "0")}
          </small>
        )}
      </div>
      <div className="you-card-meta">
        <Avatar user={post.author} size={36} />
        <div>
          <strong>{post.body || file?.name || "Видео"}</strong>
          <small>{post.author.name}</small>
          <small>
            {time(post.created_at)} · {post.likes || 0} нравится
          </small>
        </div>
      </div>
    </button>
  );
}
function YouAuth({ onLogin }: { onLogin: () => Promise<void> }) {
  const [register, setRegister] = useState(false),
    [name, setName] = useState(""),
    [handle,setHandle]=useState(""),
    [acceptedTerms,setAcceptedTerms]=useState(false),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("auth/" + (register ? "register" : "login"), "POST", {
        name, handle, ...(register ? {acceptedTerms,legalVersion:"1.1"} : {}),
        password,
        bio: "",
      });
      await onLogin();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="you-app you-auth">
      <section>
        <h1>
          <Play /> YouTelejka
        </h1>
        <p>Все видео TELEJKA в отдельном видеосервисе.</p>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api("auth/use-telejka", "POST");
              await onLogin();
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Продолжить с аккаунтом TELEJKA
        </button>
        <h2>
          {register ? "Новый аккаунт YouTelejka" : "Войти в другой аккаунт"}
        </h2>
        <form onSubmit={submit}>
          <input
            required
            placeholder="Имя"
            aria-label="Имя"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="username"
          />
          {register&&<input required aria-label="Ник для упоминаний" placeholder="@ник без пробелов" autoCapitalize="none" autoComplete="off" spellCheck={false} minLength={2} maxLength={33} value={handle} onChange={e=>setHandle(e.target.value)}/>}
          <input
            required
            type="password"
            placeholder="Пароль"
            aria-label="Пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={register ? "new-password" : "current-password"}
          />
          {register ? <RegistrationAgreement checked={acceptedTerms} onChange={setAcceptedTerms}/> : <LegalLinks/>}
          <button disabled={busy || (register && !acceptedTerms)}>
            {register ? "Создать аккаунт" : "Войти"}
          </button>
        </form>
        <button onClick={() => {setAcceptedTerms(false);setRegister(!register)}}>
          {register ? "У меня есть аккаунт" : "Создать отдельный аккаунт"}
        </button>
        <p>
          Аккаунты общие для двух сервисов. Отдельный аккаунт можно использовать
          и в TELEJKA.
        </p>
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}

function FollowAuthor({ id }: { id: string }) {
  const [state, setState] = useState<{
      followers: number;
      subscribed: boolean;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void api<{ followers: number; subscribed: boolean }>("follows/" + id)
      .then((v) => {
        if (live) setState(v);
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <div className="you-follow-actions">
      <button
        disabled={!state || busy}
        onClick={async () => {
          setBusy(true);
          try {
            setState(
              await api("follows/" + id, state?.subscribed ? "DELETE" : "POST"),
            );
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {state?.subscribed ? "Вы подписаны" : "Подписаться"}
        {state ? " · " + state.followers : ""}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

function useCover(file?: Attachment) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true,
      object = "";
    setUrl("");
    if (file)
      void loadAttachment(file)
        .then((blob) => {
          if (alive) {
            object = URL.createObjectURL(blob);
            setUrl(object);
          }
        })
        .catch(() => {});
    return () => {
      alive = false;
      if (object) URL.revokeObjectURL(object);
    };
  }, [file?.id]);
  return url;
}
function DraftCover({
  file,
  onRemove,
  disabled,
}: {
  file: File;
  onRemove: () => void;
  disabled: boolean;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const object = URL.createObjectURL(file);
    setUrl(object);
    return () => URL.revokeObjectURL(object);
  }, [file]);
  return (
    <div className="you-cover-preview">
      {url && <img src={url} alt="Предпросмотр обложки" />}
      <button type="button" disabled={disabled} onClick={onRemove}>
        Убрать обложку
      </button>
    </div>
  );
}
