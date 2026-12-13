import {parseRange} from './media-range'
import {db} from './db'
import {z} from 'zod'
import {formats} from './site-formats'
const color=z.string().regex(/^#[0-9a-f]{6}$/i)
const slug=z.string().regex(/^[a-zа-яё0-9][a-zа-яё0-9-]{1,48}[a-zа-яё0-9]$/).refine(s=>!['api','register','feed','admin','adadmin','music','youtelejka','maker','public','login','auth','settings','support'].includes(s))
const schema=z.object({title:z.string().trim().min(1).max(100),bg:color,ink:color,accent:color,divider:color.optional(),panel:color.optional(),playerBg:color.optional(),icons:color.optional(),progress:color.optional(),blocks:z.array(z.object({kind:z.enum(['title','text','image','audio','video','button','line']),width:z.number().int().min(10).max(100).optional(),lineColor:color.optional(),mediaId:z.uuid().optional(),imageId:z.uuid().optional(),text:z.string().max(4000),url:z.string().max(2048).refine(s=>!s||/^https:\/\//i.test(s)&&URL.canParse(s)),align:z.enum(['left','center','right'])})).max(80)})
export type Site=z.infer<typeof schema>
export async function sites(req:Request,path:string[],input:unknown,user:string){
 const sql=db(),send=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}})
 if(path.length===1&&req.method==='GET')return send(await sql`SELECT slug,draft->>'title' title,live IS NOT NULL published FROM maker_sites WHERE owner_id=${user} ORDER BY updated DESC`)
 const pos=path[1]==='public'?2:1
 const kind=path[pos]
 if(req.method==='GET'&&(kind==='audio'||kind==='video')&&path[pos+1]){
 const id=z.uuid().safeParse(path[pos+1])
 if(!id.success)return send({},404)
 const [file]=await sql`SELECT mime,size FROM uploads u WHERE u.id=${id.data} AND ready AND chat_id IS NULL AND (u.owner_id=${user||null}::uuid OR EXISTS(SELECT 1 FROM maker_sites s WHERE s.owner_id=u.owner_id AND s.live->'blocks' @> ${sql.json([{kind,mediaId:id.data}])}::jsonb))`
 if(!file||!formats[kind].includes(file.mime))return send({},404)
 const size=Number(file.size), range=parseRange(req.headers.get('range'),size)
 if(!range)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
 const {start,end,partial}=range
 let offset=start
 const headers=new Headers({'Content-Type':file.mime,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
 if(partial)headers.set('Content-Range','bytes '+start+'-'+end+'/'+size)
 return new Response(new ReadableStream({async pull(controller){
 const [chunk]=await sql`SELECT data FROM upload_chunks WHERE upload_id=${id.data} AND idx=${Math.floor(offset/262144)}`
 const skip=offset%262144
 const bytes=new Uint8Array(chunk.data).subarray(skip,skip+end-offset+1)
 if(!bytes.length)throw Error('Missing media data')
 controller.enqueue(bytes)
 offset+=bytes.length
 if(offset>end)controller.close()
 }}),{status:partial?206:200,headers})
 }
 const imagePath=path[1]==='public'?2:1
 if(req.method==='GET'&&path[imagePath]==='image'&&path[imagePath+1]){
 const id=z.uuid().safeParse(path[imagePath+1])
 if(!id.success)return send({},404)
 const [file]=await sql`SELECT mime,chunks FROM uploads u WHERE u.id=${id.data} AND ready AND chat_id IS NULL AND mime IN ('image/jpeg','image/png','image/webp','image/gif') AND (u.owner_id=${user||null}::uuid OR EXISTS(SELECT 1 FROM maker_sites s WHERE s.owner_id=u.owner_id AND s.live->'blocks' @> ${sql.json([{kind:'image',imageId:id.data}])}::jsonb))`
 if(!file)return send({},404)
 let index=0
 return new Response(new ReadableStream({async pull(controller){
 const [part]=await sql`SELECT data FROM upload_chunks WHERE upload_id=${id.data} AND idx=${index}`
 if(!part)throw Error('Missing image data')
 controller.enqueue(new Uint8Array(part.data))
 if(++index>=file.chunks)controller.close()
 }}),{headers:{'Content-Type':file.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 }
 const pub=path[1]==='public',id=slug.safeParse(path[pub?2:1])
 if(!id.success)return send({error:'Адрес занят или недопустим. Используйте 3–50 букв, цифры и дефис.'},400)
 const key=id.data
 if(req.method==='GET'){
 const [row]=pub?await sql`SELECT live doc FROM maker_sites WHERE slug=${key}`:await sql`SELECT draft doc FROM maker_sites WHERE slug=${key} AND owner_id=${user}`
 return row?.doc?send(row.doc):send({error:'Сайт не найден'},404)}
 if(req.method!=='POST'||pub)return send({},405)
 const data=z.object({doc:schema,action:z.enum(['save','publish','hide']),create:z.boolean()}).safeParse(input)
 if(!data.success)return send({error:'Проверьте название, текст и HTTPS-ссылки.'},400)
 const {doc,action,create}=data.data
 const media=doc.blocks.filter(b=>b.kind==='video'||b.kind==='audio')
 if(action==='publish'&&media.some(b=>!b.mediaId))return send({error:'Выберите файл для каждого блока аудио и видео.'},400)
 const files=media.flatMap(b=>b.mediaId?[b.mediaId]:[])
 if(files.length){
 const rows=await sql`SELECT id,mime FROM uploads WHERE id IN ${sql(files)} AND owner_id=${user} AND ready AND chat_id IS NULL`
 if(media.some(b=>b.mediaId&&!rows.some(r=>r.id===b.mediaId&&formats[b.kind as keyof typeof formats].includes(r.mime))))return send({error:'Файл недоступен или формат не подходит.'},400)
 }
 const ids=[...new Set(doc.blocks.flatMap(b=>b.kind==='image'&&b.imageId?[b.imageId]:[]))]
 if(ids.length&&(await sql`SELECT id FROM uploads WHERE id IN ${sql(ids)} AND owner_id=${user} AND ready AND chat_id IS NULL AND mime IN ('image/jpeg','image/png','image/webp','image/gif')`).length!==ids.length)return send({error:'Изображение недоступно.'},400)
 if(action==='publish'&&(!doc.blocks.length||doc.blocks.some(b=>(b.kind==='button'&&!b.url)||(b.kind==='image'&&!b.imageId&&!b.url))))return send({error:'Добавьте блоки и выберите изображения и заполните ссылки кнопок.'},400)
 const rows=await sql`INSERT INTO maker_sites(slug,owner_id,draft,live) VALUES(${key},${user},${sql.json(doc)},CASE WHEN ${action}='publish' THEN ${sql.json(doc)}::jsonb END) ON CONFLICT(slug) DO UPDATE SET draft=excluded.draft,updated=now(),live=CASE WHEN ${action}='hide' THEN NULL WHEN ${action}='publish' THEN excluded.draft ELSE maker_sites.live END WHERE maker_sites.owner_id=${user} AND NOT ${create} RETURNING slug`
 return rows.length?send({ok:true}):send({error:'Этот адрес уже занят.'},409)
}
