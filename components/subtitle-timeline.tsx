"use client";
import { useRef, useState, type PointerEvent } from "react";
import type { Caption } from "@/lib/video-details";
import { TelejkaPlayer } from "./telejka-player";
import { Plus, Trash2 } from "lucide-react";
const time = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
export function SubtitleTimeline({src,value,onChange,disabled=false}:{src?:string;value:Caption[];onChange:(v:Caption[])=>void;disabled?:boolean}) {
  const video=useRef<HTMLVideoElement>(null), rail=useRef<HTMLDivElement>(null);
  const drag=useRef<{index:number;mode:string;x:number;start:number;end:number;width:number}|null>(null);
  const [duration,setDuration]=useState(60),[position,setPosition]=useState(0),[selected,setSelected]=useState(-1),[zoom,setZoom]=useState(1);
  const length=Math.max(duration,...value.map(s=>s.end),1), cue=value[selected];
  function update(index:number,patch:Partial<Caption>) { onChange(value.map((s,i)=>i===index?{...s,...patch}:s)); }
  function seek(t:number){ const next=Math.max(0,Math.min(length,t));setPosition(next);if(video.current)video.current.currentTime=next; }
  function start(e:PointerEvent<HTMLElement>,index:number,mode:string){if(disabled)return;e.stopPropagation();e.preventDefault();setSelected(index);e.currentTarget.setPointerCapture(e.pointerId);drag.current={index,mode,x:e.clientX,start:value[index].start,end:value[index].end,width:rail.current?.getBoundingClientRect().width || 1};}
  function move(e:PointerEvent<HTMLElement>){const d=drag.current;if(!d)return;const delta=(e.clientX-d.x)/d.width*length;let start=d.start,end=d.end;if(d.mode==='start')start=Math.max(0,Math.min(end-.1,start+delta));else if(d.mode==='end')end=Math.min(length,Math.max(start+.1,end+delta));else{start=Math.max(0,Math.min(length-(end-start),start+delta));end=start+d.end-d.start;}update(d.index,{start:Math.round(start*100)/100,end:Math.round(end*100)/100});}
  function stop(){drag.current=null;}
  return <section className="subtitle-timeline" aria-label="Таймлайн субтитров">
    {src && <TelejkaPlayer key={src} ref={video} src={src} preload="metadata" captions={value} captionHotkey onLoadedMetadata={e=>{if(Number.isFinite(e.currentTarget.duration))setDuration(Math.min(86400,e.currentTarget.duration));}} onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)} />}
    <div className="subtitle-toolbar"><span>{time(position)} / {time(length)}</span><label>Масштаб<input aria-label="Масштаб таймлайна" type="range" min="1" max="10" step=".5" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label><button type="button" disabled={disabled || value.length>=1500 || position>=length} onClick={()=>{onChange([...value,{start:Math.min(position,length-.1),end:Math.min(length,position+3),text:'Новая реплика'}]);setSelected(value.length);}}><Plus size={16}/>Реплика</button></div>
    <input className="subtitle-seek" aria-label="Позиция видео" type="range" min="0" max={length} step=".05" value={Math.min(position,length)} onChange={e=>seek(Number(e.target.value))}/>
    <div className="subtitle-scroll"><div ref={rail} className="subtitle-rail" style={{width:`${zoom*100}%`}} onClick={e=>{const r=e.currentTarget.getBoundingClientRect();seek((e.clientX-r.left)/r.width*length);}}>
      <div className="subtitle-ruler">{Array.from({length:11},(_,i)=><span key={i} style={{left:`${i*10}%`}}>{time(length*i/10)}</span>)}</div>
      {value.map((s,i)=><div key={i} className={'subtitle-cue'+(selected===i?' selected':'')} style={{left:`${s.start/length*100}%`,width:`${(s.end-s.start)/length*100}%`}} onPointerDown={e=>start(e,i,'move')} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onClick={e=>{e.stopPropagation();setSelected(i);}}>
        <button type="button" className="cue-handle" aria-label={`Начало реплики ${i+1}`} onPointerDown={e=>start(e,i,'start')} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}/><span>{s.text}</span><button type="button" className="cue-handle" aria-label={`Конец реплики ${i+1}`} onPointerDown={e=>start(e,i,'end')} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}/>
      </div>)}<i className="subtitle-playhead" style={{left:`${position/length*100}%`}}/>
    </div></div>
    <small>Передвигай реплику или тяни её края. Точное время и текст можно изменить ниже. Кнопка CC включает предпросмотр субтитров.</small>
    <select aria-label="Выбрать реплику" value={cue?selected:-1} onChange={e=>{setSelected(Number(e.target.value));const s=value[Number(e.target.value)];if(s)seek(s.start);}}><option value={-1}>Выбрать реплику</option>{value.map((s,i)=><option key={i} value={i}>{time(s.start)} · {s.text.slice(0,60)}</option>)}</select>
    {cue && <fieldset disabled={disabled}><div className="you-form-row"><label>Начало, сек<input type="number" step=".1" min="0" max={cue.end-.1} value={cue.start} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))update(selected,{start:Math.max(0,Math.min(cue.end-.1,n))});}}/></label><label>Конец, сек<input type="number" step=".1" min={cue.start+.1} max={length} value={cue.end} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))update(selected,{end:Math.min(length,Math.max(cue.start+.1,n))});}}/></label></div><label>Текст реплики<textarea maxLength={500} value={cue.text} onChange={e=>update(selected,{text:e.target.value})}/></label><button type="button" onClick={()=>{onChange(value.filter((_,i)=>i!==selected));setSelected(-1);}}><Trash2 size={16}/>Удалить реплику</button></fieldset>}
  </section>;
}
