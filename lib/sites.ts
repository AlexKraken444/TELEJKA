import {db} from './db'
import {z} from 'zod'
const color=z.string().regex(/^#[0-9a-f]{6}$/i)
const slug=z.string().regex(/^[a-zа-яё0-9][a-zа-яё0-9-]{1,48}[a-zа-яё0-9]$/).refine(s=>!['api','register','feed','admin','adadmin','music','youtelejka','maker','public','login','auth','settings','support'].includes(s))
const schema=z.object({title:z.string().trim().min(1).max(100),bg:color,ink:color,accent:color,blocks:z.array(z.object({kind:z.enum(['title','text','image','button','line']),text:z.string().max(4000),url:z.string().max(2048).refine(s=>!s||/^https:\/\//i.test(s)&&URL.canParse(s)),align:z.enum(['left','center','right'])})).max(80)})
export type Site=z.infer<typeof schema>
export async function sites(req:Request,path:string[],input:unknown,user:string){
 const sql=db(),send=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}})
 if(path.length===1&&req.method==='GET')return send(await sql`SELECT slug,draft->>'title' title,live IS NOT NULL published FROM maker_sites WHERE owner_id=${user} ORDER BY updated DESC`)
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
 if(action==='publish'&&(!doc.blocks.length||doc.blocks.some(b=>['button','image'].includes(b.kind)&&!b.url)))return send({error:'Добавьте блоки и заполните ссылки картинок и кнопок.'},400)
 const rows=await sql`INSERT INTO maker_sites(slug,owner_id,draft,live) VALUES(${key},${user},${sql.json(doc)},CASE WHEN ${action}='publish' THEN ${sql.json(doc)}::jsonb END) ON CONFLICT(slug) DO UPDATE SET draft=excluded.draft,updated=now(),live=CASE WHEN ${action}='hide' THEN NULL WHEN ${action}='publish' THEN excluded.draft ELSE maker_sites.live END WHERE maker_sites.owner_id=${user} AND NOT ${create} RETURNING slug`
 return rows.length?send({ok:true}):send({error:'Этот адрес уже занят.'},409)
}
