"use client"
import {useEffect,useState} from 'react'
import {ArrowUp,ArrowDown,Trash2,Plus,Eye,Save,Globe} from 'lucide-react'
import type {Site} from '@/lib/sites'
import {api,errorText} from '@/components/shared'
import {SiteView} from '@/components/site-view'
import {uploadFiles} from '@/components/media'
import {formats} from '@/lib/site-formats'
import './maker.css'
const empty:Site={title:'Мой сайт',bg:'#faf9f4',ink:'#192921',accent:'#38694e',blocks:[]}
const kinds={title:'Заголовок',text:'Текст',image:'Фото / GIF',audio:'Аудио',video:'Видео',button:'Кнопка',line:'Линия'}
type Block=Site['blocks'][number]
export default function Maker(){
 const [doc,set]=useState(empty),[key,slug]=useState(''),[saved,lock]=useState(false),[busy,wait]=useState(false),[preview,show]=useState(false),[msg,say]=useState(''),[list,all]=useState<{slug:string,title:string,published:boolean}[]>([])
 function refresh(){return api<typeof list>('sites').then(all).catch(e=>say(errorText(e)))}
 useEffect(()=>{void refresh()},[])
 function update(blocks:Block[]){set({...doc,blocks});say('')}
 async function save(action:string){wait(true);try{await api('sites/'+encodeURIComponent(key),'POST',{doc,action,create:!saved});lock(true);say(action==='publish'?'Сайт опубликован':action==='hide'?'Сайт снят с публикации':'Черновик сохранён');await refresh()}catch(e){say(errorText(e))}finally{wait(false)}}
 const live=list.some(s=>s.slug===key&&s.published)
 return <main className="maker"><header><a href="/feed">← TELEJKA</a><strong>Site Maker</strong><button onClick={()=>show(!preview)}><Eye size={16}/>{preview?'Редактор':'Просмотр'}</button><button disabled={busy||!key} onClick={()=>save('save')}><Save size={16}/>Сохранить</button><button className="publish" disabled={busy||!key} onClick={()=>save('publish')}><Globe size={16}/>Опубликовать</button></header>
 {msg&&<p role="status">{msg}</p>}
 {live&&<p><a target="_blank" rel="noopener" href={'/'+key}>telejka.vercel.app/{key} ↗</a> <button disabled={busy} onClick={()=>save('hide')}>Снять с публикации</button></p>}
 <div className={preview?'wide':'workspace'}>{!preview&&<aside inert={busy}>
 <select aria-label="Мои сайты" value={saved?key:''} disabled={busy} onChange={async e=>{const k=e.target.value;wait(true);try{set(k?await api<Site>('sites/'+k):empty);slug(k);lock(!!k);say('')}catch(e){say(errorText(e))}finally{wait(false)}}}><option value="">＋ Новый сайт</option>{list.map(s=><option key={s.slug} value={s.slug}>{s.title} · /{s.slug}</option>)}</select>
 <label>Название<input value={doc.title} maxLength={100} onChange={e=>set({...doc,title:e.target.value})}/></label>
 <label>telejka.vercel.app/<input placeholder="название-сайта" disabled={saved||busy} value={key} onChange={e=>slug(e.target.value.toLowerCase().replace(/\s/g,'-'))}/></label>
 <div>{(['bg','ink','accent'] as const).map((k,i)=><label key={k}>{['Фон','Текст','Кнопки'][i]}<input type="color" value={doc[k]} onChange={e=>set({...doc,[k]:e.target.value})}/></label>)}</div>
 <details><summary>Полосы и плеер TELEJKA</summary>
 <div>{([['divider','Разделители','#bfc5bf'],['panel','Панель','#15251d'],['playerBg','Фон плеера',doc.panel??'#15251d'],['icons','Иконки и время','#ffffff'],['progress','Перемотка','#a4cc72']] as const).map(([field,label,fallback])=><label key={field}>{label}<input type="color" value={doc[field]??fallback} onChange={e=>set({...doc,[field]:e.target.value})}/></label>)}</div>
 {doc.playerBg&&<button onClick={()=>set({...doc,playerBg:undefined})}>Фон в цвет панели</button>}
 </details>
 <strong>Добавить блок</strong><div>{(Object.keys(kinds) as Block['kind'][]).map(kind=><button key={kind} onClick={()=>update([...doc.blocks,{kind,text:kinds[kind],url:'',align:'left'}])}><Plus size={14}/>{kinds[kind]}</button>)}</div>
 {doc.blocks.map((b,i)=>{function patch(p:Partial<Block>){update(doc.blocks.map((v,j)=>j===i?{...v,...p}:v))}function move(j:number){const a=[...doc.blocks];a.splice(i,1);a.splice(j,0,b);update(a)}
 return <section key={i}><div><strong>{kinds[b.kind]}</strong><button aria-label="Выше" disabled={!i} onClick={()=>move(i-1)}><ArrowUp size={15}/></button><button aria-label="Ниже" disabled={i===doc.blocks.length-1} onClick={()=>move(i+1)}><ArrowDown size={15}/></button><button aria-label="Удалить блок" onClick={()=>update(doc.blocks.filter((_,j)=>i!==j))}><Trash2 size={15}/></button></div>
 {b.kind==='line'&&<div><label>Цвет полосы<input type="color" value={b.lineColor??doc.divider??'#bfc5bf'} onChange={e=>patch({lineColor:e.target.value})}/></label>{b.lineColor&&<button onClick={()=>patch({lineColor:undefined})}>Общий цвет</button>}</div>}
 {(b.kind==='image'||b.kind==='video')&&<><label>Ширина · {b.width?b.width+'%':'Авто'}<input type="range" min="10" max="100" value={b.width??100} onChange={e=>patch({width:Number(e.target.value)})}/></label><div>{[25,50,75,100].map(width=><button key={width} onClick={()=>patch({width})}>{width}%</button>)}<button onClick={()=>patch({width:undefined})}>Авто</button></div></>}
 {b.kind!=='line'&&<><textarea aria-label={kinds[b.kind]} value={b.text} onChange={e=>patch({text:e.target.value})}/><select aria-label="Выравнивание" value={b.align} onChange={e=>patch({align:e.target.value as Block['align']})}><option value="left">Слева</option><option value="center">По центру</option><option value="right">Справа</option></select></>}
 {(b.kind==='image'||b.kind==='audio'||b.kind==='video')&&<label className="maker-file">{b.imageId||b.url||b.mediaId?'Заменить файл':'Выбрать файл'}
 <input type="file" accept={formats[b.kind].join(',')} onChange={async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file)return
 const kind=b.kind as keyof typeof formats
 if(!formats[kind].includes(file.type)||!file.size||file.size>(kind==='video'?1073741824:26214400)){say('Проверьте формат и размер файла.');return}
 wait(true);say('Загружаем файл…')
 try{
 if(kind==='image'){const img=new Image();const src=URL.createObjectURL(file);try{img.src=src;await img.decode()}catch{throw Error('Не удалось открыть изображение.')}finally{URL.revokeObjectURL(src)}}
 const [item]=await uploadFiles([file]);patch({...(kind==='image'?{imageId:item.id}:{mediaId:item.id}),url:'',text:b.text===kinds[kind]||b.mediaId?file.name:b.text})
 }catch(err){say(errorText(err))}finally{wait(false)}
 }}/><small>{{image:'JPG, PNG, WebP, GIF · до 25 МБ',audio:'MP3, M4A, OGG, WAV, WebM · до 25 МБ',video:'MP4, WebM, OGG, MOV · до 1 ГБ'}[b.kind]}</small></label>}
 {b.kind==='button'&&<input aria-label="Ссылка HTTPS" placeholder="https://" value={b.url} onChange={e=>patch({url:e.target.value})}/>}</section>})}</aside>}
 <article>{doc.blocks.length?<SiteView doc={doc} editing/>:<p>Добавьте первый блок, чтобы начать</p>}</article></div></main>
}
