"use client";
import { LegalLinks } from "./legal-links";
import { VerificationRequest } from "./verification-request";
import {CallProvider,CallButtons} from "./calls";
import {MentionContext,RichText} from "./rich-text";
import {AIChat} from "./ai-chat";
import {RoundRecorder} from "./round-recorder";
import type {MessageReply} from "./encrypted-message";
import {GifPicker} from "./gif-picker";
import type {Attachment} from "./media";

import {VideoFeed} from "./video-feed";
import {Channels,type Channel} from "./channels";
import {revisionPoll} from '@/lib/poll';
import {PostTools,RepostCard,EditContent} from "./content-tools";
import {MobileNavigation} from "./mobile-navigation";
import {OnlineContext,useOnline,OnlineStatus,ChatActivity} from "./presence";
import {VoiceRecorder} from "./voice-recorder";
import {Polls,FollowControl,InlinePoll} from "./social-extras";
import {StudioRuntime} from "./studio";
import {GlassSettings} from './glass-settings';

import {InstallBanner} from './install-banner';
import {Marketplace} from './economy';
import {InstallApp} from "./install-app";

import {PushSettings,PushSync} from "./push-settings";
import { ProfileMusic } from "./profile-music";
import {
  DailyVisit,
  Rewards,
  PlusSettings,
  BlockedUsers,
  ProfileActions,
  ChatActions,
  Reactions,
} from "./community";
import { PopularHashtags } from "./popular-hashtags";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Hash,
  Heart,
  Home,
  Phone,
  Paperclip,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  Send,
  SendHorizontal,
  Settings,
  Sparkles,
  Trash2,
  Users,
  UserRound,
  X,
  Camera,
  Clapperboard,
  Radio,
} from "lucide-react";
import type { User, Post, Comment, Chat, Message } from "@/lib/types";
import {
  api,
  Avatar,
  Logo,
  UserName,
  errorText,
  readAvatar,
  time,
} from "./shared";
import { ThemeToggle, Notifications, registerDevice } from "./preferences";
import {RandomAdvertisement,useAdvertisements,TransferButton,TransferReceipt} from './commerce';
import { FilePicker, uploadFiles, MediaList } from "./media";
import { EncryptedMessage } from "./encrypted-message";
import { encryptMessage, type PublicDevice } from "@/lib/crypto-chat";
const OpenVideoContext = createContext<(post: Post, fileId: string) => void>(() => {});
type Tab = "videos" | "market" | "plus" | "rewards" | "feed" | "chats" | "people" | "profile" | "account";
export function SocialApp({ initialUser }: { initialUser: User }) {
 const [serviceError,setServiceError]=useState('');useEffect(()=>{const update=(e:Event)=>setServiceError((e as CustomEvent<string>).detail);window.addEventListener('telejka-service-status',update);return()=>window.removeEventListener('telejka-service-status',update)},[]);
 const online=useOnline();const [rightOpen,setRightOpen]=useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () =>
      document.documentElement.style.setProperty(
        "--app-height",
        `${viewport?.height ?? window.innerHeight}px`,
      );
    update();
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      document.documentElement.style.removeProperty("--app-height");
    };
  }, []);
  const [videoStart,setVideoStart]=useState<{post:Post;fileId:string}|null>(null);
  const [viewed, setViewed] = useState<User | null>(null),
    [returnTab, setReturnTab] = useState<Tab>("feed");
  const [user, setUser] = useState(initialUser),
    [tab, setTab] = useState<Tab>("feed"),
    [error, setError] = useState(""),
    [chatId, setChatId] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if(params.get('view')==='videos')setTab('videos');
    if(params.has('channel'))setTab('chats');
    const chat = params.get('chat');
    if (params.get('account') === initialUser.id && chat && /^[0-9a-f-]{36}$/i.test(chat)) {
      setChatId(chat); setTab('chats'); window.history.replaceState(null, '', '/feed');
    }
  }, [initialUser.id]);
  useEffect(()=>{const navigate=(event:Event)=>{const next=(event as CustomEvent).detail;if(['feed','chats','people','profile','plus','rewards','market'].includes(next))setTab(next)};window.addEventListener('studio-tab',navigate);return()=>window.removeEventListener('studio-tab',navigate)},[]);
  const [people, setPeople] = useState<User[]>([]),
    [query, setQuery] = useState("");
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api<User[]>(`users?q=${encodeURIComponent(query)}`)
        .then((v) => {
          if (active) setPeople(v);
        })
        .catch((e) => {
          if (active) setError(errorText(e));
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);
  async function startChat(person: User) {
    try {
      const chat = await api<{ id: string }>("chats", "POST", {
        userIds: [person.id],
        isGroup: false,
      });
      setChatId(chat.id);
      setTab("chats");
    } catch (e) {
      setError(errorText(e));
    }
  }
  const [mentioned,focusPost]=useState<Post|null>(null);
  useEffect(()=>{const id=new URLSearchParams(location.search).get("mention");if(id&&/^[a-f0-9-]{36}$/i.test(id))void api<Post>("posts/"+id).then(focusPost).catch(e=>setError(errorText(e)))},[]);
  const mentionLookup=useRef(0);
  async function openMention(name:string){
    const token=++mentionLookup.current;
    const key=(s:string)=>s.normalize("NFKC").replaceAll(" ","").toLocaleLowerCase("ru");
    setError("");
    try{
      const person=(await api<User[]>("users?q="+encodeURIComponent(name)+"&exact=1")).find(p=>key(p.handle??p.name)===key(name));
      if(token!==mentionLookup.current)return;
      if(!person)throw Error("Пользователь @"+name+" не найден.");
      openProfile(person);
    }catch(e){if(token===mentionLookup.current)setError(errorText(e))}
  }
  function openProfile(person: User) {
    mentionLookup.current++;
    if (person.id === user.id) {
      setTab("profile");
      return;
    }
    if (tab !== "account") setReturnTab(tab);
    setViewed(person);
    setTab("account");
    window.scrollTo({ top: 0 });
  }
  const nav = [
    { key: "feed" as const, label: "Лента", icon: Home },
    { key: "videos" as const, label: "Лента видосиков", icon: Clapperboard },

    { key: "chats" as const, label: "Сообщения", icon: MessageCircle },
    { key: "people" as const, label: "Люди", icon: Users },
    { key: "rewards" as const, label: "БАТОНчики", icon: Sparkles },
    { key: "market" as const, label: "Рынок", icon: Sparkles },
    { key: "profile" as const, label: "Профиль", icon: UserRound },
    { key: "plus" as const, label: "Подписки", icon: Settings },
  ];
  return (
    <CallProvider user={user}><OpenVideoContext.Provider value={(post,fileId)=>{setVideoStart({post,fileId});setTab("videos");window.scrollTo({top:0})}}><OnlineContext.Provider value={online}><StudioRuntime/><MobileNavigation tab={tab} onChange={setTab}/><div className={`app-shell ${tab === "chats" ? "is-chat" : ""} ${tab === "chats" && chatId ? "conversation-open" : ""}`}>
      <PushSync userId={user.id}/><DailyVisit userId={user.id} />
      <Notifications
        userId={user.id}
        onOpen={(id) => {
          setChatId(id);
          setTab("chats");
        }}
      />
      <aside className="sidebar">
        <Logo />
        <nav>
          {nav.map((item) => (
            <button
              key={item.key}
              data-studio-tab={item.key}
              className={`nav-item ${item.key === "rewards" || item.key === "plus" ? "mobile-extra" : ""} ${tab === item.key ? "active" : ""} ${item.key === "profile" && (tab === "plus" || tab === "rewards") ? "mobile-parent-active" : ""}`}
              aria-current={tab === item.key ? "page" : undefined}
              onClick={() => setTab(item.key)}
            >
              <item.icon size={21} />
              <span>{item.label}</span>
              {tab === item.key && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <button
          className="primary write-button" data-studio-action="compose"
          onClick={() => {
            setTab("feed");
            setTimeout(() => document.getElementById("post-body")?.focus(), 50);
          }}
        >
          <Plus size={20} />
          <span>Написать пост</span>
        </button>
        <a className="secondary" href="/maker">Site Maker ↗</a>
        <a className="secondary" href="/music" target="_blank" rel="noopener">Telejka MUSIC ↗</a>
        <button className="secondary" onClick={()=>window.open("/youtelejka","YouTelejka","popup,width=1280,height=860")}>YouTelejka ↗</button>
        <div className="sidebar-bottom">
          <ThemeToggle />
          <button className="user-switch" onClick={() => setTab("profile")}>
            <Avatar user={user} size={38} />
            <span>
              <strong>
                <UserName user={user} />
              </strong>
              <small>Мой профиль</small>
            </span>
            <ChevronRight size={16} />
          </button>
          <button
            className="logout" data-studio-action="logout"
            onClick={async () => {
              try {
                await api("auth/logout", "POST", {});
                window.location.assign("/register");
              } catch (e) {
                setError(errorText(e));
              }
            }}
          >
            <LogOut size={15} />
            <span>Выйти из аккаунта</span>
          </button>
        </div>
      </aside>
      <MentionContext.Provider value={openMention}><main className={`main-content view-${tab} ${tab === "chats" ? "chat-main" : ""}`}>
        <div className="mobile-brand">
          <Logo />
          <a className="you-mobile-launch" href="/maker">Sites</a><a className="you-mobile-launch" href="/music" target="_blank" rel="noopener">MUSIC</a><button className="you-mobile-launch" onClick={()=>window.open("/youtelejka","YouTelejka","popup,width=1280,height=860")}>YouTelejka</button><button className="icon-button mobile-right-toggle" aria-label="Хэштеги и люди" onClick={()=>setRightOpen(!rightOpen)}><Hash size={20}/></button><ThemeToggle />
        </div>
        {error && (
          <div className="error global-error" role="alert">
            {error}
            <button
              className="icon-button"
              onClick={() => setError("")}
              aria-label="Закрыть ошибку"
            >
              <X size={15} />
            </button>
          </div>
        )}
        {serviceError&&<p className="error service-status" role="status">{serviceError} Повторные запросы временно приостановлены.</p>}{tab === "feed" && <><InstallBanner userId={user.id}/>{mentioned?<><button className="secondary" onClick={()=>{focusPost(null);history.replaceState(null,"","/feed")}}>← Вся лента</button><PostCard post={mentioned} user={user} onPerson={openProfile} onChange={()=>void api<Post>("posts/"+mentioned.id).then(focusPost).catch(()=>focusPost(null))}/></>:<Feed user={user} onPerson={openProfile} />}</>}

        {tab === "videos" && <VideoFeed embedded initial={videoStart?.post} fileId={videoStart?.fileId} user={user} onClose={()=>{setVideoStart(null);setTab("feed")}} onPerson={openProfile}/>}
        {tab === "account" && viewed && (
          <PublicProfile
            key={viewed.id}
            person={viewed}
            user={user}
            onBack={() => setTab(returnTab)}
            onChat={() => startChat(viewed)}
            onPerson={openProfile}
          />
        )}
        {tab === "chats" && (
          <Chats
            user={user}
            initialChatId={chatId}
            onSelected={setChatId}
            onPerson={openProfile}
          />
        )}
        {tab === "people" && (
          <>
            <Header title="Люди" />
            <div className="section-pad">
              <label className="search-field">
                <Search size={18} />
                <input
                  placeholder="Найти по имени"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div className="people-list">
                {people.map((person) => (
                  <Person
                    key={person.id}
                    person={person}
                    onProfile={() => openProfile(person)}
                    onChat={() => startChat(person)}
                  />
                ))}
                {!people.length && (
                  <Empty
                    icon={<Users size={30} />}
                    title="Пока никого не нашли"
                    text="Пригласи друзей или попробуй другое имя."
                  />
                )}
              </div>
            </div>
          </>
        )}
        {tab === "plus" && <><Header title="Подписки" subtitle="Подписка, оформление и приватность"/><PlusSettings userId={user.id} onSaved={setUser}/></>}
        {(tab === "profile" || tab === "plus" || tab === "rewards" || tab === "market") && <nav className="mobile-settings-tabs" aria-label="Настройки аккаунта"><button className={tab==='profile'?'active':''} onClick={()=>setTab('profile')}>Профиль</button><button className={tab==='rewards'?'active':''} onClick={()=>setTab('rewards')}>БАТОНчики</button><button className={tab==='plus'?'active':''} onClick={()=>setTab('plus')}>Подписки</button><button className={tab==='market'?'active':''} onClick={()=>setTab('market')}>Рынок</button></nav>}
        {tab === "profile" && (
          <>
            <Profile user={user} onSaved={setUser} />
          </>
        )}
        {tab === "rewards" && <Rewards onUpdated={setUser} />}{tab === "market" && <Marketplace user={user} onUpdated={setUser}/>}
      </main></MentionContext.Provider>
      {(tab !== "chats" || rightOpen) && (
        <aside className={`rightbar ${rightOpen?"mobile-right-open":""}`}><button className="mobile-right-close" onClick={()=>setRightOpen(false)}>Закрыть ×</button>
          <PopularHashtags />
          <div className="right-title">
            <h3>Новые лица</h3>
            <Users size={17} />
          </div>
          {people.slice(0, 4).map((person) => (
            <button
              className="suggested"
              key={person.id}
              onClick={() => openProfile(person)}
            >
              <Avatar user={person} size={38} />
              <span>
                <strong>
                  <UserName user={person} />
                </strong>
                <small>{person.bio || "Уже в TELEJKA"}</small>
              </span>
              <Plus size={16} />
            </button>
          ))}
          {!people.length && (
            <p className="muted small">Пользователей пока нет.</p>
          )}
          <button
            className="text-button discover"
            onClick={() => setTab("people")}
          >
            Найти людей <ArrowRightIcon />
          </button>
        </aside>
      )}
    </div></OnlineContext.Provider></OpenVideoContext.Provider></CallProvider>
  );
}
function ArrowRightIcon() {
  return <ArrowUpRight size={15} />;
}
function Header({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>
          {title}
          <span className="heading-dot">.</span>
        </h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
function Empty({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="empty">
      <span>{icon}</span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function Person({
  person,
  onChat,
  onProfile,
}: {
  person: User;
  onChat: () => void;
  onProfile: () => void;
}) {
  return (
    <div className="person">
      <button
        className="avatar-link"
        onClick={onProfile}
        aria-label={`Профиль ${person.name}`}
      >
        <Avatar user={person} />
      </button>
      <div>
        <button className="author-name" onClick={onProfile}>
          <strong>
            <UserName user={person} />
          </strong>
        </button>
        <p><RichText text={person.bio || ""}/></p><OnlineStatus id={person.id}/><small>{person.follower_count ?? 0} подписчиков</small>
      </div>
      <button className="secondary" aria-label={`Написать ${person.name}`} onClick={onChat}>
        <MessageCircle size={16} />
        <span>Написать</span>
      </button>
    </div>
  );
}
function Feed({
  user,
  onPerson,
  mine = false,
  authorId,
}: {
  user: User;
  onPerson: (u: User) => void;
  mine?: boolean;
  authorId?: string;
}) {
  const adSlots=useAdvertisements(!mine&&!authorId);
  const [files, setFiles] = useState<File[]>([]);
  const [posts, setPosts] = useState<Post[]>([]),
    [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [more, setMore] = useState(false),
    [filter, setFilter] = useState(mine);
  async function refresh(offset = 0) {
    try {
      const data = await api<Post[]>(
        `posts?offset=${offset}&mine=${filter}&${authorId ? "author=" + authorId : ""}`,
      );
      setPosts((v) => (offset ? [...v, ...data] : data));
      setMore(data.length === 20);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
    setLoading(true);
    api<Post[]>(`posts?mine=${filter}&${authorId ? "author=" + authorId : ""}`)
      .then((data) => {
        if (active) {
          setPosts(data);
          setMore(data.length === 20);
        }
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, authorId]);
  async function publish(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const attachments = await uploadFiles(files);
      await api("posts", "POST", {
        body,
        attachmentIds: attachments.map((a) => a.id),
      });
      setFiles([]);
      setBody("");
      await refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {!mine && !authorId && <Header title="Лента" />}
      {!mine && !authorId && (
        <div className="feed-tabs">
          <button
            className={!filter ? "selected" : ""}
            onClick={() => setFilter(false)}
          >
            Все посты
          </button>
          <button
            className={filter ? "selected" : ""}
            onClick={() => setFilter(true)}
          >
            Мои посты
          </button>
          <button
            className="refresh-feed" data-studio-action="refreshFeed"
            onClick={() => refresh()}
            aria-label="Обновить ленту"
          >
            Обновить ↻
          </button>
        </div>
      )}
      {!mine && !authorId && (
        <form className="composer" onSubmit={publish}>
          <Avatar user={user} />
          <div className="composer-inner">
            <textarea
              title="Упомянуть человека: @имяфамилия без пробелов" id="post-body"
              placeholder={`Что у тебя нового, ${user.name}?`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={2000}
              rows={3}
            />
            <FilePicker files={files} onChange={setFiles} disabled={busy} />
            <div className="composer-bottom">
              <span>
                <span className="live-dot" />{" "}
                {user.is_private ? "Для выбранных людей" : "Видно всем"}
                {body.length > 0 && ` · ${body.length}/2000`}
              </span>
              <button
                className="primary"
                data-studio-action="publishPost" disabled={busy || (!body.trim() && !files.length)}
              >
                {busy ? "Публикуем…" : "Опубликовать"}
                <ArrowUpRight size={17} />
              </button>
            </div>
          </div>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Polls user={user} readOnly={!!authorId || !!mine} onCreated={()=>refresh()}/>
      {loading ? (
        <p className="loading">Загружаем ленту…</p>
      ) : posts.length ? (
        <div>
          {posts.map((post,index) => (
            <div key={post.id}>
            <PostCard
              key={post.id}
              post={post}
              user={user}
              onPerson={onPerson}
              onChange={() => refresh()}
            />
            {(index+1)%3===0&&adSlots.length>0&&<RandomAdvertisement slots={adSlots} userId={user.id}/>}
            </div>
          ))}
        </div>
      ) : (
        <Empty
          icon={<Sparkles size={28} />}
          title={filter ? "Постов пока нет" : "Постов пока нет"}
          text=""
        />
      )}
      {more && (
        <button
          className="load-more secondary"
          onClick={() => refresh(posts.length)}
        >
          Показать ещё <ArrowDown size={16} />
        </button>
      )}
    </>
  );
}
function PostCard({
  post,
  user,
  onPerson,
  onChange,
}: {
  post: Post;
  user: User;
  onPerson: (u: User) => void;
  onChange: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const openVideo=useContext(OpenVideoContext);
  const [liked, setLiked] = useState(post.liked),
    [likes, setLikes] = useState(post.likes),
    [open, setOpen] = useState(false),
    [comments, setComments] = useState<Comment[]>([]),
    [gif,setGif]=useState<Attachment|null>(null),
    [body, setBody] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [liking, setLiking] = useState(false),
    [commentMore, setCommentMore] = useState(false),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    setLiked(post.liked);
    setLikes(post.likes);
  }, [post.liked, post.likes]);
  useEffect(()=>{if(new URLSearchParams(location.search).get("mention")===post.id){setOpen(true);void load()}},[post.id]);
  async function load(offset = 0) {
    setLoading(true);
    try {
      const data = await api<Comment[]>(
        `posts/${post.id}/comments?offset=${offset}`,
      );
      setComments((v) => (offset ? [...v, ...data] : data));
      setCommentMore(data.length === 50);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }
  async function like() {
    if (liking) return;
    setLiking(true);
    try {
      await api(`posts/${post.id}/like`, "POST", { liked: !liked });
      setLikes((v) => v + (liked ? -1 : 1));
      setLiked(!liked);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLiking(false);
    }
  }
  async function comment(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const attachments = await uploadFiles(files);
      await api(`posts/${post.id}/comments`, "POST", {
        body,
        gif:gif?.id,
        attachmentIds: attachments.map((a) => a.id),
      });
      setGif(null);
      setFiles([]);
      setBody("");
      await load();
      onChange();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="post">
      <button
        className="avatar-link"
        onClick={() => onPerson(post.author)}
        aria-label={`Профиль ${post.author.name}`}
      >
        <Avatar user={post.author} />
      </button>
      <div className="post-content">
        <div className="post-heading">
          <button className="author-name" onClick={() => onPerson(post.author)}>
            <UserName user={post.author} />
          </button>
          {post.author.id === user.id && <span className="you-tag">ты</span>}
          <time dateTime={post.created_at}>{time(post.created_at)}</time>
          {post.author.id === user.id && (
            <button
              className="icon-button delete-post"
              aria-label="Удалить пост"
              onClick={async () => {
                if (!confirm("Удалить этот пост и комментарии к нему?")) return;
                try {
                  await api(`posts/${post.id}`, "DELETE");
                  onChange();
                } catch (e) {
                  setError(errorText(e));
                }
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
        <>{post.poll_id?<InlinePoll id={post.poll_id} user={user}/>:<p className="post-body">{<RichText text={post.body}/>}</p>}</>
        {post.is_repost&&<RepostCard id={post.repost_id}/>}
        <MediaList items={post.attachments} youPostId={post.id} onOpenVideo={file=>openVideo(post,file.id)}/>{post.edited_at&&<small className="edited-label">отредактировано</small>}<PostTools post={post} userId={user.id} onChange={onChange}/>
        <Reactions
          path={"posts/" + post.id}
          initial={post.reactions}
          user={user}
        />
        <div className="post-actions">
          <button
            className={liked ? "is-liked" : ""}
            disabled={liking}
            onClick={like}
            aria-label={liked ? "Убрать лайк" : "Поставить лайк"}
          >
            <Heart size={18} fill={liked ? "currentColor" : "none"} />
            {likes || ""}
          </button>
          <button
            onClick={() => {
              if (!open) load();
              setOpen(!open);
            }}
          >
            <MessageCircle size={18} />
            {post.comments || ""}
            <span>Обсудить</span>
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {open && (
          <div className="comments">
            {comments.map((c) => (
              <div className="comment" key={c.id}>
                <button
                  className="avatar-link"
                  onClick={() => onPerson(c.author)}
                  aria-label={`Профиль ${c.author.name}`}
                >
                  <Avatar user={c.author} size={30} />
                </button>
                <div>
                  <button
                    className="author-name"
                    onClick={() => onPerson(c.author)}
                  >
                    <strong>
                      <UserName user={c.author} />
                    </strong>
                  </button>
                  <p>{<RichText text={c.body}/>}</p>
                  <MediaList items={c.attachments} />
                  <small>{time(c.created_at)}{c.edited_at?" · отредактировано":""}</small>{c.author.id===user.id&&<div className="content-tools"><EditContent maxLength={1000} body={c.body} onSave={async body=>{await api(`posts/${post.id}/comments/${c.id}`,"PATCH",{body});await load()}}/><button type="button" onClick={async()=>{if(!confirm("Удалить комментарий?"))return;try{await api(`posts/${post.id}/comments/${c.id}`,"DELETE");await load();onChange()}catch(e){setError(errorText(e))}}}>Удалить</button></div>}
                </div>
              </div>
            ))}
            {loading && <p className="muted small">Загружаем комментарии…</p>}
            {commentMore && (
              <button
                className="text-button"
                onClick={() => load(comments.length)}
              >
                Ещё комментарии
              </button>
            )}
            <FilePicker files={files} onChange={setFiles} disabled={busy} />
            <GifPicker plus={user.plus_active} value={gif} onChange={setGif}/>
            <form onSubmit={comment} className="comment-form">
              <input
                aria-label="Комментарий"
                placeholder="Добавить к разговору…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={1000}
              />
              <button
                className="icon-button"
                disabled={busy || (!body.trim() && !files.length)}
                aria-label="Отправить комментарий"
              >
                <Send size={17} />
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
function PublicProfile({
  person,
  user,
  onBack,
  onChat,
  onPerson,
}: {
  person: User;
  user: User;
  onBack: () => void;
  onChat: () => void;
  onPerson: (u: User) => void;
}) {
  const [profile, setProfile] = useState<User & { post_count?: number }>(
      person,
    ),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<User & { post_count: number }>(`users/${person.id}`)
      .then((p) => {
        if (active) setProfile(p);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [person.id]);
  return (
    <>
      <Header
        title="Профиль"
        action={
          <button className="secondary" onClick={onBack}>
            <ArrowLeft size={18} />
            Назад
          </button>
        }
      />
      <section className="public-profile">
        <Avatar user={profile} size={88} />
        <h2>
          <UserName user={profile} />
        </h2>
        {profile.handle&&<p>@{profile.handle}</p>}<OnlineStatus id={profile.id}/><FollowControl target={profile.id} userId={user.id}/>{profile.bio && <p className="profile-bio">{profile.bio}</p>}
        {profile.can_view !== false && <ProfileMusic userId={profile.id} />}
        <p className="muted">
          {profile.post_count !== undefined
            ? `Публикаций: ${profile.post_count}`
            : ""}
          {profile.created_at
            ? ` · В TELEJKA с ${new Intl.DateTimeFormat("ru", { month: "long", year: "numeric" }).format(new Date(profile.created_at))}`
            : ""}
        </p>
        <button
          className="primary"
          disabled={profile.can_view === false}
          onClick={onChat}
        >
          <MessageCircle size={18} />
          Написать сообщение
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
      <ProfileActions user={user} person={profile} onChanged={setProfile} />
      {profile.can_view === false ? (
        <p className="section-pad">
          {profile.blocked ? "Пользователь заблокирован" : "Аккаунт закрыт 🔐"}
        </p>
      ) : (
        <>
          <h3 className="profile-posts-title">Публикации</h3>
          <Feed user={user} authorId={person.id} onPerson={onPerson} />
        </>
      )}
    </>
  );
}
function Profile({
  user,
  onSaved,
}: {
  user: User;
  onSaved: (user: User) => void;
}) {
  const [name, setName] = useState(user.name),
    [bio, setBio] = useState(user.bio),
    [avatar, setAvatar] = useState(user.avatar),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      onSaved(await api<User>("me", "PATCH", { name, bio, avatar }));
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Header
        title="Твой профиль"
        action={
          <button
            className="secondary"
            onClick={async () => {
              try {
                await api("auth/logout", "POST", {});
                window.location.assign("/register");
              } catch (e) {
                setError(errorText(e));
              }
            }}
          >
            <LogOut size={16} />
            <span>Выйти</span>
          </button>
        }
      />
      <div className="profile-cover" />
      <form className="profile-form" onSubmit={save}>
        {user.handle&&<strong>@{user.handle}</strong>}
        <div className="settings-section-title"><span>01</span><div><h2>Данные профиля</h2><p>Как тебя видят другие пользователи</p></div></div>
        <div className="profile-avatar">
          <label className="upload-avatar">
            <Avatar user={{ name, avatar, color: user.color }} size={86} />
            <span className="camera-badge">
              <Camera size={15} />
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Изменить аватар"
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
          {avatar && (
            <button
              type="button"
              className="text-button"
              onClick={() => setAvatar(null)}
            >
              Убрать фото
            </button>
          )}
        </div>
        <label className="field-label">
          Имя пользователя
          <input
            value={name}
            required
            minLength={2}
            maxLength={32}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        <p className="muted small">
          Используется для входа. После изменения входи под новым именем.
        </p>
        <label className="field-label">
          О себе
          <textarea
            value={bio}
            maxLength={240}
            rows={3}
            onChange={(e) => {
              setBio(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" data-studio-action="saveProfile" disabled={busy}>
          {saved ? (
            <>
              <Check size={17} /> Сохранено
            </>
          ) : busy ? (
            "Сохраняем…"
          ) : (
            "Сохранить изменения"
          )}
        </button>
      </form>
      <div className="section-pad">
        {!user.verified && <VerificationRequest user={user} />}
        <ProfileMusic userId={user.id} />
      </div>
      <FollowControl target={user.id} userId={user.id}/>{user.can_manage_verification&&<a className="secondary admin-link" href="/admin">Редактор сайта</a>}<GlassSettings/>
      <PushSettings userId={user.id}/><BlockedUsers/><LegalLinks/>
      <h3 className="profile-posts-title">Твои публикации</h3>
      <Feed user={user} onPerson={() => {}} mine />
    </>
  );
}
function chatName(chat: Chat, userId: string) {
  return chat.is_group
    ? chat.title || "Группа"
    : chat.participants.find((p) => p.id !== userId)?.name || "Личный чат";
}
function Chats({
  user,
  initialChatId,
  onSelected,
  onPerson,
}: {
  user: User;
  initialChatId: string | null;
  onSelected: (id: string | null) => void;
  onPerson: (u: User) => void;
}) {
  const [chats, setChats] = useState<Chat[]>([]),
    [selected, setSelected] = useState<string | null>(initialChatId),
    [creating, setCreating] = useState(false),
    [error, setError] = useState(""),
    [search, setSearch] = useState("");
  useEffect(() => {
    let active = true,inFlight=false;
    const poll=revisionPoll<Chat[]>("chats");
    const load = () => {
      if (document.hidden||inFlight) return;
      inFlight=true;
      poll()
        .then((v) => {
          if (active && v) {
            setChats(v);
            setError("");
          }
        })
        .catch((e) => {
          if (active) setError(errorText(e));
        }).finally(()=>{inFlight=false});
    };
    load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const [filter,setFilter]=useState<'all'|'direct'|'groups'|'channels'>('all');
  const [channelRows,setChannelRows]=useState<Channel[]>([]),[selectedChannel,setSelectedChannel]=useState<string|null>(null);
  const refreshChannels=()=>api<Channel[]>('channels').then(setChannelRows).catch(e=>setError(errorText(e)));
  useEffect(()=>{let active=true;const load=()=>{if(!document.hidden)api<Channel[]>('channels').then(rows=>{if(active)setChannelRows(rows)}).catch(()=>{})};load();const t=setInterval(load,30000);const initial=new URLSearchParams(location.search).get('channel');if(initial&&/^[0-9a-f-]{36}$/i.test(initial)){setSelectedChannel(initial);onSelected(initial)}return()=>{active=false;clearInterval(t)}},[]);
  function chooseChannel(id:string){setSelected(null);setSelectedChannel(id);onSelected(id);refreshChannels()}
  function closeChannel(){setSelectedChannel(null);onSelected(null);refreshChannels()}
  const current = chats.find((c) => c.id === selected);
  return (
    <>
      <Header
        title="Сообщения"
        action={
          <div className="channel-toolbar"><button className="secondary" data-studio-action="newChat" onClick={() => setCreating(true)}>
            <Plus size={18} />
            <span>Новый чат</span>
          </button>{user.plus_active&&<button className="secondary" onClick={()=>chooseChannel("new")}>Создать канал</button>}</div>
        }
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className={`messenger ${(selected||selectedChannel) ? "has-selected" : ""}`}>
        <section className="chat-list">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label="Поиск чатов"
              placeholder="Найти разговор"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="chat-filters" aria-label="Фильтр чатов">{([{key:"all",label:"Все"},{key:"direct",label:"Личные"},{key:"groups",label:"Группы"},{key:"channels",label:"Каналы"}] as const).map(item=><button key={item.key} aria-pressed={filter===item.key} className={filter===item.key?"active":""} onClick={()=>setFilter(item.key)}>{item.label}</button>)}</div>
          {(filter==='all'||filter==='direct')&&"telejka ai".includes(search.toLowerCase())&&<button className={"chat-item "+(selected==='telejka-ai'?'selected':'')} onClick={()=>{setSelectedChannel(null);setSelected("telejka-ai");onSelected("telejka-ai")}}><span className="ai-avatar">AI</span><span><strong>TELEJKA AI</strong><small>Личный ИИ-помощник</small></span></button>}
          {(filter==='all'||filter==='channels')&&channelRows.filter(c=>c.title.toLowerCase().includes(search.toLowerCase())).map(c=><button className={`chat-item ${selectedChannel===c.id?'selected':''}`} key={c.id} onClick={()=>chooseChannel(c.id)}><Avatar user={{name:c.title,avatar:c.avatar||null,color:'var(--green)'}}/><span><strong>{c.title}</strong><small>Канал · {c.subscribers} подписчиков</small></span></button>)}
          {chats
            .filter(()=>filter!=="channels")
            .filter(c=>filter==="all"||(filter==="groups"?c.is_group:!c.is_group))
            .filter((c) =>
              chatName(c, user.id).toLowerCase().includes(search.toLowerCase()),
            )
            .map((chat) => (
              <button
                className={`chat-item ${selected === chat.id ? "selected" : ""}`}
                key={chat.id}
                onClick={() => {
                  setSelectedChannel(null);setSelected(chat.id);
                  onSelected(chat.id);
                }}
              >
                {chat.is_group ? (
                  <span className="group-avatar">
                    <Users size={22} />
                  </span>
                ) : (
                  <Avatar
                    user={
                      chat.participants.find((p) => p.id !== user.id) || user
                    }
                  />
                )}
                <span>
                  <strong>
                    {chat.is_group ? (
                      chatName(chat, user.id)
                    ) : (
                      <UserName
                        user={
                          chat.participants.find((p) => p.id !== user.id) ||
                          user
                        }
                      />
                    )}
                  </strong>
                  <small>
                    {chat.last_body === "🔒 Зашифрованное сообщение"
                      ? "сообщение"
                      : chat.last_body || "Нет сообщений"}
                  </small>
                </span>
                <time className="chat-row-time">{new Date(chat.updated_at).toLocaleDateString()===new Date().toLocaleDateString()?new Date(chat.updated_at).toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit"}):new Date(chat.updated_at).toLocaleDateString("ru",{day:"numeric",month:"short"})}</time>
              </button>
            ))}
          {!chats.length && !channelRows.length && filter!=="all" && filter!=="direct" && (
            <Empty
              icon={<MessageCircle size={25} />}
              title="Нет чатов"
              text="Создай личный чат или собери друзей в группу."
            />
          )}
        </section>
        <section className="chat-window">
          {selected==="telejka-ai"?<AIChat userId={user.id} onBack={()=>{setSelected(null);onSelected(null)}}/>:selectedChannel?<Channels key={selectedChannel} user={user} initialSelection={selectedChannel} onBack={closeChannel} onChoose={chooseChannel}/>:current ? (
            <Conversation
              key={current.id}
              chat={current}
              user={user}
              onPerson={onPerson}
              onDeleted={async () => {
                setSelected(null);
                onSelected(null);
                try {
                  setChats(await api<Chat[]>("chats"));
                } catch (e) {
                  setError(errorText(e));
                }
              }}
              onBack={() => {
                setSelected(null);
                onSelected(null);
              }}
            />
          ) : (
            <Empty
              icon={<MessageCircle size={38} />}
              title={selected ? "Открываем разговор…" : "Выберите чат"}
              text="Выбери чат слева или напиши кому-то первым."
            />
          )}
        </section>
      </div>
      {creating && (
        <NewChat
          onClose={() => setCreating(false)}
          onCreated={async (id) => {
            setCreating(false);
            setSelected(id);
            onSelected(id);
            try {
              setChats(await api<Chat[]>("chats"));
            } catch (e) {
              setError(errorText(e));
            }
          }}
        />
      )}
    </>
  );
}
function Conversation({
  onDeleted,
  chat,
  user,
  onBack,
  onPerson,
}: {
  chat: Chat;
  onDeleted: () => void;
  user: User;
  onBack: () => void;
  onPerson: (u: User) => void;
}) {

  const [reply,setReply]=useState<MessageReply|null>(null),[pins,setPins]=useState<Message[]>([]),[showPins,setShowPins]=useState(false);
  useEffect(()=>{let live=true;const load=()=>{if(!document.hidden)void api<Message[]>(`chats/${chat.id}/pins`).then(rows=>{if(live)setPins(rows)}).catch(()=>{})};load();const timer=setInterval(load,10000);return()=>{live=false;clearInterval(timer)}},[chat.id]);
  async function pin(message:Message){try{setPins(await api<Message[]>(`chats/${chat.id}/pins`+(pins.some(p=>p.id===message.id)?"/"+message.id:""),pins.some(p=>p.id===message.id)?'DELETE':'POST',{messageId:message.id}))}catch(e){setError(errorText(e))}}
  const [files, setFiles] = useState<File[]>([]),
    [keyWarning, setKeyWarning] = useState<{
      value: string;
    } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]),
    [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(true),
    [showMembers, setShowMembers] = useState(false);
  const scroll = useRef<HTMLDivElement>(null),
    nearBottom = useRef(true),
    first = useRef(true);
  function merge(incoming: Message[]) {
    setMessages((old) => {
      const map = new Map(old.map((m) => [m.id, m]));
      incoming.forEach((m) => map.set(m.id, m));
      return [...map.values()].sort(
        (a, b) =>
          a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
      );
    });
  }
  useEffect(() => {
    let active = true,inFlight=false;
    const poll=revisionPoll<Message[]>(`chats/${chat.id}/messages`);
    const load = () => {
      if (document.hidden||inFlight) return;
      inFlight=true;
      poll()
        .then((data) => {
          if (active && data) {
            merge(data);
            if (first.current) {
              setMore(data.length === 100);
              first.current = false;
            }
            setError("");
            setLoading(false);
          }
        })
        .catch((e) => {
          if (active) {
            setError(errorText(e));
            setLoading(false);
          }
        }).finally(()=>{inFlight=false});
    };
    load();
    const timer = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [chat.id]);
  useEffect(() => {
    if (nearBottom.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages]);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy || (!body.trim() && !files.length)) return;
    setBusy(true);
    try {
      await registerDevice(user.id);
      const devices = await api<PublicDevice[]>(`chats/${chat.id}/keys`);
      if (
        chat.participants.some((p) => !devices.some((d) => d.user_id === p.id))
      )
        throw Error(
          "Чтобы начать переписку, все участники должны хотя бы раз открыть обновлённую TELEJKA.",
        );
      const value = devices
        .map((d) => d.id + ":" + d.public_key.n)
        .sort()
        .join("|");
      const pin = "telejka-peers:" + user.id + ":" + chat.id;
      const previous = localStorage.getItem(pin);
      if (previous && previous !== value) {
        setKeyWarning({ value });
        throw Error(
          "Участник вошёл с другого устройства. Подтвердите продолжение переписки.",
        );
      }
      if (!previous) localStorage.setItem(pin, value);
      const attachments = await uploadFiles(files, chat.id);
      const envelope = await encryptMessage(
        chat.id,
        { body, attachments, ...(reply?{reply}:{}) },
        devices,
      );
      await api(`chats/${chat.id}/messages`, "POST", {
        envelope,
        clientId: crypto.randomUUID(),
        attachmentIds: attachments.map((a) => a.id),
      });
      setFiles([]);
      setBody("");
      setReply(null);
      nearBottom.current = true;
      merge(await api<Message[]>(`chats/${chat.id}/messages`));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function older() {
    try {
      const data = await api<Message[]>(
        `chats/${chat.id}/messages?before=${encodeURIComponent(messages[0].created_at)}`,
      );
      const el = scroll.current;
      const height = el?.scrollHeight || 0;
      nearBottom.current = false;
      merge(data);
      setMore(data.length === 100);
      requestAnimationFrame(() => {
        if (el) el.scrollTop += el.scrollHeight - height;
      });
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <>
      <div className="conversation-heading">
        <ChatActions chat={chat} user={user} onDeleted={onDeleted} />
        <CallButtons chat={chat}/>
        <button
          className="icon-button back-chat"
          onClick={onBack}
          aria-label="К списку чатов"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <strong>
            {chat.is_group ? (
              chatName(chat, user.id)
            ) : (
              <UserName
                user={chat.participants.find((p) => p.id !== user.id) || user}
              />
            )}
          </strong>
          <small>
            {chat.is_group
              ? `${chat.participants.length} участников`
              : <OnlineStatus id={chat.participants.find(p=>p.id!==user.id)?.id||user.id}/> }
          </small><ChatActivity chatId={chat.id} body={body} uploading={busy&&files.length>0}/>
        </div>
        <button
          className="icon-button"
          aria-label="Участники чата"
          onClick={() => setShowMembers(!showMembers)}
        >
          <Users size={19} />
        </button>
      </div>
      {showMembers && (
        <div className="members-panel">
          {chat.participants.map((p) => (
            <button
              key={p.id}
              onClick={() => onPerson(p)}
              className="member-link"
            >
              <Avatar user={p} size={25} />
              <UserName user={p} />
              {p.id === user.id && " (ты)"}
            </button>
          ))}
        </div>
      )}
      {pins.length>0&&<section className="chat-pins"><button type="button" onClick={()=>setShowPins(!showPins)}>Закреплённые сообщения · {pins.length}</button>{showPins&&<div className="chat-pins-list">{pins.map(m=><article key={m.id}><strong>{m.author.name}</strong>{m.poll_id?<span>Опрос</span>:m.baton_amount?<span>{m.baton_amount} БАТОНчиков</span>:<EncryptedMessage message={m} chatId={chat.id} userId={user.id}/>}<button type="button" onClick={()=>void pin(m)}>Открепить</button></article>)}</div>}</section>}
      <div
        className="messages"
        ref={scroll}
        onScroll={() => {
          const el = scroll.current;
          if (el)
            nearBottom.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        }}
      >
        {more && (
          <button className="text-button older" onClick={older}>
            Предыдущие сообщения
          </button>
        )}
        {loading && <p className="loading">Загружаем сообщения…</p>}
        {!loading && !messages.length && (
          <Empty
            icon={<SendHorizontal size={28} strokeWidth={1.7} />}
            title="Нет сообщений"
            text=""
          />
        )}
        {messages.map((m) => (
          <div
            key={m.id} id={"message-"+m.id}
            className={`message ${m.user_id === user.id ? "own" : ""}`}
          >
            {chat.is_group && m.user_id !== user.id && (
              <strong>
                <UserName user={m.author} />
              </strong>
            )}
            {m.baton_amount?<TransferReceipt amount={m.baton_amount} own={m.user_id===user.id}/>:m.poll_id?<InlinePoll id={m.poll_id} user={user} chatId={chat.id}/>:<EncryptedMessage message={m} chatId={chat.id} userId={user.id} onReply={setReply} />}
            <Reactions
              path={"messages/" + m.id}
              initial={m.reactions}
              user={user}
            />
            <div className="message-footer"><button type="button" onClick={()=>void pin(m)}>{pins.some(p=>p.id===m.id)?"Открепить":"Закрепить"}</button>{(m.poll_id||m.baton_amount)&&<button type="button" onClick={()=>setReply({id:m.id,name:m.author.name,body:m.poll_id?"Опрос":"Перевод БАТОНчиков"})}>Ответить</button>}<time dateTime={m.created_at} title={time(m.created_at)}>
              {new Intl.DateTimeFormat("ru", {
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(m.created_at))}
            </time></div>
          </div>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {keyWarning && (
        <div className="security-panel">
          <strong>Новое устройство у участника</strong>
          <button
            className="secondary"
            onClick={() => {
              localStorage.setItem(
                "telejka-peers:" + user.id + ":" + chat.id,
                keyWarning.value,
              );
              setKeyWarning(null);
              setError("");
            }}
          >
            Продолжить переписку
          </button>
        </div>
      )}
      <Polls user={user} chatId={chat.id}/>
      <div className="chat-files">
        <FilePicker files={files} onChange={setFiles} disabled={busy} chat inputId="chat-file-input" />
      </div>
      {reply&&<div className="reply-draft"><div><strong>Ответ · {reply.name}</strong><p>{reply.body}</p></div><button type="button" onClick={()=>setReply(null)} aria-label="Отменить ответ">×</button></div>}
      <form className="message-form" onSubmit={send}><RoundRecorder disabled={busy||files.length>=4} onFile={file=>setFiles(current=>[...current,file].slice(0,4))}/>{!chat.is_group&&<TransferButton chatId={chat.id} name={chat.participants.find(p=>p.id!==user.id)?.name||"Собеседник"} onSent={()=>{void api<Message[]>(`chats/${chat.id}/messages`).then(merge).catch(e=>setError(errorText(e)))}}/>}<VoiceRecorder disabled={busy||files.length>=4||(!user.plus_active&&!user.mini_active)} onFile={file=>setFiles(current=>[...current,file].slice(0,4))}/>
        <label className="message-attach icon-button" htmlFor="chat-file-input" title="Прикрепить файл"><Paperclip size={21}/><span className="sr-only">Прикрепить файл</span></label>
        <textarea
          placeholder="Напиши что-нибудь…"
          aria-label="Сообщение"
          rows={1}
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          className="primary"
          aria-label="Отправить сообщение" data-studio-action="sendMessage"
          disabled={busy || (!body.trim() && !files.length)}
        >
          <Send size={19} />
        </button>
      </form>
    </>
  );
}
function NewChat({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [group, setGroup] = useState(false),
    [title, setTitle] = useState(""),
    [query, setQuery] = useState(""),
    [people, setPeople] = useState<User[]>([]),
    [selected, setSelected] = useState<User[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    const t = setTimeout(
      () =>
        api<User[]>(`users?q=${encodeURIComponent(query)}`)
          .then((v) => {
            if (active) setPeople(v);
          })
          .catch((e) => {
            if (active) setError(errorText(e));
          }),
      200,
    );
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query]);
  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const chat = await api<{ id: string }>("chats", "POST", {
        isGroup: group,
        title,
        userIds: selected.map((p) => p.id),
      });
      onCreated(chat.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="modal"
      onCancel={onClose}
      aria-labelledby="new-chat-title"
    >
      <div className="modal-heading">
        <h2 id="new-chat-title">Новый разговор</h2>
        <button className="icon-button" onClick={onClose} aria-label="Закрыть">
          <X size={20} />
        </button>
      </div>
      <div className="segmented">
        <button
          className={!group ? "selected" : ""}
          onClick={() => {
            setGroup(false);
            setSelected([]);
          }}
        >
          Личный чат
        </button>
        <button
          className={group ? "selected" : ""}
          onClick={() => {
            setGroup(true);
            setSelected([]);
          }}
        >
          Группа
        </button>
      </div>
      <form onSubmit={create}>
        {group && (
          <label className="field-label">
            Название группы
            <input
              placeholder="Как назовём вашу компанию?"
              required
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        )}
        <label className="search-field">
          <Search size={17} />
          <input
            autoFocus
            placeholder="Найти людей по имени"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {selected.length > 0 && (
          <div className="selected-people">
            {selected.map((p) => (
              <button
                type="button"
                key={p.id}
                onClick={() =>
                  setSelected((v) => v.filter((x) => x.id !== p.id))
                }
              >
                {p.name}
                <X size={12} />
              </button>
            ))}
          </div>
        )}
        <div className="select-people">
          {people.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() =>
                setSelected((v) =>
                  v.some((x) => x.id === p.id)
                    ? v.filter((x) => x.id !== p.id)
                    : group
                      ? [...v, p].slice(0, 49)
                      : [p],
                )
              }
            >
              <Avatar user={p} size={36} />
              <strong>
                <UserName user={p} />
              </strong>
              <span
                className={`checkbox ${selected.some((x) => x.id === p.id) ? "checked" : ""}`}
              >
                {selected.some((x) => x.id === p.id) && <Check size={14} />}
              </span>
            </button>
          ))}
          {!people.length && (
            <p className="muted">
              Пользователей пока нет. Пригласи друзей в TELEJKA.
            </p>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button
          className="primary auth-submit"
          disabled={busy || !selected.length}
        >
          {busy
            ? "Создаём…"
            : group
              ? `Создать группу · ${selected.length + 1}`
              : "Начать разговор"}
          <ArrowUpRight size={17} />
        </button>
      </form>
    </dialog>
  );
}
