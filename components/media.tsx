"use client";
import {TelejkaPlayer} from "./telejka-player";
import {useVideoAmbient} from "./use-video-ambient";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Paperclip, X } from "lucide-react";
import { api, errorText } from "./shared";
import { bytes64, from64, encryptFile, decryptFile } from "@/lib/crypto-chat";
export type Attachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  key?: string;
  iv?: string;
};
const publicTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
];
const inlineTypes = [...publicTypes,"audio/webm","audio/mp4","audio/ogg","audio/mpeg","audio/wav","audio/x-wav"];
export function FilePicker({
  files,
  onChange,
  disabled = false,
  chat = false,
  inputId,
}: {
  files: File[];
  onChange: (f: File[]) => void;
  disabled?: boolean;
  chat?: boolean;
  inputId?: string;
}) {
  const [error, setError] = useState("");
  return (
    <div className="file-picker">
      <label className="secondary">
        <Paperclip size={17} />
        <span>{chat ? "Файлы" : "Фото / видео"}</span>
        <input
          id={inputId}
          aria-label={chat ? "Прикрепить файл" : "Прикрепить фото или видео"}
          type="file"
          multiple
          disabled={disabled}
          accept={chat ? undefined : publicTypes.join(",")}
          onChange={(e) => {
            const incoming = [...files, ...Array.from(e.target.files ?? [])];
            e.target.value = "";
            if (incoming.length > 4) {
              setError("Можно прикрепить до 4 файлов.");
              return;
            }
            if (
              incoming.some((f) => f.size === 0 || f.size > (!chat && f.type.startsWith("video/") ? 1073741824 : 25 * 1024 * 1024))
            ) {
              setError("Видео в ленте — до 1 ГБ свободного места; остальные файлы — до 25 МБ.");
              return;
            }
            if (!chat && incoming.some((f) => !publicTypes.includes(f.type))) {
              setError("Выберите фото или видео поддерживаемого формата.");
              return;
            }
            setError("");
            onChange(incoming);
          }}
        />
      </label>
      {files.map((f, i) => (
        <div className="draft-attachment" key={i}>
          <DraftPreview file={f} />
          <button
            type="button"
            disabled={disabled}
            className="file-chip"
            key={i}
            onClick={() => onChange(files.filter((_, j) => i !== j))}
          >
            {f.name}
            <X size={13} />
          </button>
        </div>
      ))}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
function DraftPreview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!publicTypes.includes(file.type)) return;
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  if (!url) return null;
  return file.type.startsWith("image/") ? (
    <img src={url} alt={file.name} />
  ) : (
    <TelejkaPlayer src={url} name={file.name} round={file.name.startsWith("Кружок-")} preload="metadata" />
  );
}
export async function uploadFiles(
  files: File[],
  chatId: string | null = null,
): Promise<Attachment[]> {
  const attachments: Attachment[] = [];
  for (const file of files) {
    const encrypted = chatId ? await encryptFile(await file.arrayBuffer()) : null;
    const data = encrypted?.data;
    const upload = await api<{ id: string; chunks: number }>(
      "uploads",
      "POST",
      {
        name: chatId ? "encrypted" : file.name.slice(0, 160),
        mime: chatId ? "application/octet-stream" : file.type,
        size: data?.byteLength ?? file.size,
        music: !chatId && (window.location.pathname.startsWith('/music') || window.location.pathname === '/maker' || window.location.pathname.startsWith('/youtelejka')),
        voice: !!chatId && file.name.startsWith("Голосовое-"),
        chatId,
      },
    );
    for (let i = 0; i < upload.chunks; i++)
      await api(`uploads/${upload.id}/${i}`, "POST", {
        data: bytes64(data ? data.slice(i * 262144, (i + 1) * 262144) : new Uint8Array(await file.slice(i * 262144, (i + 1) * 262144).arrayBuffer())),
      });
    await api(`uploads/${upload.id}/complete`, "POST", {});
    attachments.push({
      id: upload.id,
      name: file.name.slice(0, 160),
      mime: file.type,
      size: file.size,
      ...(encrypted ? { key: encrypted.key, iv: encrypted.iv } : {}),
    });
  }
  return attachments;
}
export function MediaList({items=[],onOpenVideo,youPostId}:{items?:Attachment[];youPostId?:string;onOpenVideo?:(file:Attachment)=>void}){
 const track=useRef<HTMLDivElement>(null);const [index,setIndex]=useState(0);const album=items.length>1;
 function move(n:number){track.current?.scrollTo({left:n*track.current.clientWidth,behavior:'smooth'})}
 return <div className={album?'media-album':'media-single'}><div ref={track} className={album?'media-list carousel-track':'media-list'} onScroll={e=>{if(album)setIndex(Math.round(e.currentTarget.scrollLeft/e.currentTarget.clientWidth))}}>{items.slice(0,4).map(item=><div className="carousel-slide" key={item.id}><Media item={item} onOpenVideo={onOpenVideo}/>{youPostId && item.mime.startsWith("video/") && (
 <a className="feed-you-link" href={"/youtelejka?"+new URLSearchParams({v:youPostId,file:item.id})} target="_blank" rel="noopener noreferrer">Смотреть в YouTelejka <ExternalLink size={16} aria-hidden="true"/></a>
 )}</div>)}</div>{album&&<div className="carousel-controls"><button type="button" disabled={index===0} onClick={()=>move(index-1)} aria-label="Предыдущее вложение">‹</button><span aria-live="polite">{index+1} / {Math.min(items.length,4)}</span><button type="button" disabled={index>=Math.min(items.length,4)-1} onClick={()=>move(index+1)} aria-label="Следующее вложение">›</button></div>}</div>
}
const attachmentCache=new Map<string,Blob>();let cacheSize=0;
const pendingAttachments=new Map<string,Promise<Blob>>();
export function loadAttachment(item:Attachment):Promise<Blob>{
 const key=[item.id,item.key||'',item.iv||'',item.mime].join(':');
 const pending=pendingAttachments.get(key);if(pending)return pending;
 const task=fetchAttachment(item).finally(()=>pendingAttachments.delete(key));pendingAttachments.set(key,task);return task;
}
async function fetchAttachment(item:Attachment):Promise<Blob>{
 const key=[item.id,item.key||'',item.iv||'',item.mime].join(':');const cached=attachmentCache.get(key);if(cached)return cached;
 const info=await api<{chunks:number;size:number}>('uploads/'+item.id);
 if(info.size>26214416||info.chunks>101)throw Error('Недопустимый размер файла.');
 const data=new Uint8Array(info.size);
 let next=0;await Promise.all(Array.from({length:Math.min(4,info.chunks)},async()=>{while(next<info.chunks){const i=next++;const chunk=await api<{data:string}>('uploads/'+item.id+'/'+i);data.set(from64(chunk.data),i*262144)}}));
 const plain=item.key&&item.iv?await decryptFile(data,item.key,item.iv):data;
 const blob=new Blob([plain as BlobPart],{type:inlineTypes.includes(item.mime)?item.mime:'application/octet-stream'});
 while(cacheSize+blob.size>32*1024*1024&&attachmentCache.size){const first=attachmentCache.keys().next().value!;cacheSize-=attachmentCache.get(first)!.size;attachmentCache.delete(first)}
 if(blob.size<=32*1024*1024){cacheSize-=attachmentCache.get(key)?.size||0;attachmentCache.set(key,blob);cacheSize+=blob.size}return blob;
}
function Media({ item,onOpenVideo }: { item: Attachment;onOpenVideo?:(file:Attachment)=>void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [downloadMenu,setDownloadMenu]=useState(false);
  const root = useRef<HTMLDivElement>(null),
    alive = useRef(true),
    loading = useRef(false);
  const inline = inlineTypes.includes(item.mime);
  const [url, setUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useVideoAmbient(video,url);
  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    setError("");
    try {
      if (!item.key && item.mime.startsWith("video/")) {
        const scope = window.location.pathname.startsWith('/youtelejka') ? '?scope=you' : '';
        if (alive.current) setUrl('/api/media/' + item.id + scope);
        return;
      }
      const blob=await loadAttachment(item);
      if(alive.current)setUrl(URL.createObjectURL(blob));
    } catch (e) {
      if (alive.current) setError(errorText(e));
    } finally {
      loading.current = false;
      if (alive.current) setBusy(false);
    }
  }, [item.id, item.mime, item.key, item.iv]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!inline || !root.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          void load();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [inline, load]);
  return (
    <div className={`media-item ${inline ? "inline-media" : ""}`} ref={root}>
      {url ? (
        <>
          {publicTypes.includes(item.mime) && item.mime.startsWith("image/") ? (
            <button type="button" className="media-image-button" aria-label="Действия с изображением" onClick={()=>setDownloadMenu(!downloadMenu)}><img src={url} alt={item.name} decoding="async" /></button>
          ) : publicTypes.includes(item.mime) &&
            item.mime.startsWith("video/") ? (
            <TelejkaPlayer
              name={item.name} round={item.name.startsWith("Кружок-")}
              ref={video}
              src={url}
              controls={!onOpenVideo}
              onClick={onOpenVideo ? e=>{e.currentTarget.pause();onOpenVideo(item)} : undefined}
              playsInline
              preload="metadata"
              onError={() =>
                setError(
                  "Браузер не поддерживает это видео. Его можно скачать через меню файла.",
                )
              }
            />
          ) : item.mime.startsWith("audio/") ? <TelejkaPlayer audio src={url} name={item.name} preload="metadata" aria-label="Голосовое сообщение"/> : null}
          {!inline&&<button type="button" onClick={()=>setDownloadMenu(!downloadMenu)}>{item.name}</button>}{downloadMenu&&<div className="media-download-menu"><a href={url} download={item.name}>Скачать</a><button type="button" onClick={()=>setDownloadMenu(false)}>Закрыть</button></div>}
        </>
      ) : inline && !error ? (
        <div className="media-placeholder" role="status">
          {item.mime.startsWith("image/")
            ? "Загружаем фото…"
            : "Загружаем видео…"}
        </div>
      ) : (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={load}
        >
          <Paperclip size={16} />
          {busy ? "Загружаем…" : item.name} · {(item.size / 1048576).toFixed(1)}{" "}
          МБ
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
