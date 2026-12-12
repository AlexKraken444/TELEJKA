import {notFound} from 'next/navigation'
import {SiteView} from '@/components/site-view'
export default async function Page({params}:{params:Promise<{site:string}>}){
 const key=decodeURIComponent((await params).site).toLowerCase()
 if(!/^[a-zа-яё0-9-]{3,50}$/.test(key))notFound()
 const r=await fetch('https://1234news.vercel.app/api/telejka/sites/public/'+encodeURIComponent(key),{cache:'no-store'})
 if([400,404].includes(r.status))notFound()
 if(!r.ok)throw Error('Сайт временно недоступен')
 const doc=await r.json()
 return <main style={{position:'relative',zIndex:1}}><title>{doc.title}</title><div style={{background:'#17221d',color:'white',padding:10,textAlign:'center',fontSize:13}}>Пользовательский сайт · <a href="/maker" style={{color:'#bfeb92'}}>TELEJKA Site Maker</a></div><SiteView doc={doc}/></main>
}
