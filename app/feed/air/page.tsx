import {ArrowLeft, Bluetooth, Download, Radio, CheckCheck, Send} from 'lucide-react'
import './air.css'

export const metadata = {title:'TelejkaAir · Чат по Bluetooth'}
export default function AirPage(){
 return <main className="air-page">
 <nav><a href="/feed"><ArrowLeft size={18}/> TELEJKA</a><span><Bluetooth size={18}/> Bluetooth</span></nav>
 <section>
 <div>
 <strong>ДЛЯ ДВУХ IPHONE · IOS 16+</strong>
 <h1>Telejka<span>Air</span></h1>
 <p>Пишите друг другу поблизости, даже когда нет интернета. Сообщения идут напрямую по Bluetooth.</p>
 <a className="air-download" href="https://github.com/AlexKraken444/TELEJKA/releases/download/air-ios/TelejkaAir.ipa"><Download size={20}/>Скачать IPA для iPhone</a>
 <small>Для установки нужен компьютер и подпись Apple ID. В Safari файл не устанавливается.</small>
 </div>
 <aside aria-label="Пример переписки">
 <div><Radio size={30}/><b>Саша<small>Bluetooth · рядом</small></b></div>
 <p>Сеть тоже пропала?<time>14:22</time></p>
 <p>Да, но тут всё работает!<time>14:22 <CheckCheck size={15}/></time></p>
 <p>Тогда жду у сцены<time>14:23</time></p>
 <footer>Сообщение… <Send size={20}/></footer>
 </aside>
 </section>
 <article><h2>Как начать разговор</h2>
 <ol><li>Скачайте IPA на компьютер. Установите приложение на каждый iPhone, например через <a href="https://sideloadly.io/" target="_blank" rel="noopener noreferrer">Sideloadly</a> с подписью своего Apple ID.</li>
 <li>Включите Bluetooth, откройте TelejkaAir на обоих телефонах и разрешите доступ к Bluetooth. Введите имена.</li>
 <li>На одном iPhone нажмите «Создать чат». На другом выберите «Найти рядом» и найдите название с тем же номером. Подтвердите подключение.</li></ol>
 <p>Оставьте приложение открытым на обоих телефонах. После отключения переписка исчезнет.</p>
 </article>
 </main>
}