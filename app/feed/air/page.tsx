import {
  ArrowLeft,
  Bluetooth,
  Download,
  Radio,
  CheckCheck,
  Send,
} from "lucide-react";
import "./air.css";

export const metadata = { title: "TelejkaAir · Чат рядом" };
export default function AirPage() {
  return (
    <main className="air-page">
      <nav>
        <a href="/feed">
          <ArrowLeft size={18} /> TELEJKA
        </a>
        <span>
          <Bluetooth size={18} /> Bluetooth
        </span>
      </nav>
      <section>
        <div>
          <strong>IPHONE + ANDROID</strong>
          <h1>
            Telejka<span>Air</span>
          </h1>
          <p>
            Сообщения напрямую по Bluetooth. Без Wi-Fi, интернета и регистрации.
            Установите приложение на оба телефона.
          </p>
          <a className="air-download" download href="/air/TelejkaAir.apk">
            <Download size={20} />
            Android · APK
          </a>{" "}
          <a
            className="air-download"
            href="https://github.com/AlexKraken444/TELEJKA/releases/download/air-ios/TelejkaAir.ipa"
          >
            <Download size={20} />
            iPhone · IPA
          </a>
          <small>
            Android 12+ · iOS 16+. Для установки IPA нужны компьютер и подпись
            Apple ID.
          </small>
          <p>
            <a href="/air/index.html">Без установки · передать текст по QR</a>
          </p>
        </div>
        <aside aria-label="Пример переписки">
          <div>
            <Radio size={30} />
            <b>
              Саша<small>Bluetooth · рядом</small>
            </b>
          </div>
          <p>
            Афигеть, прям по воздуху общаться можно, да?<time>14:22</time>
          </p>
          <p>
            Да эт ты прост на воздуханил.
            <time>
              14:22 <CheckCheck size={15} />
            </time>
          </p>
          <p>
            Никита, иди на###😊<time>14:23</time>
          </p>
          <footer>
            Сообщение… <Send size={20} />
          </footer>
        </aside>
      </section>
      <article>
        <h2>Как общаться без сети</h2>
        <ol>
          <li>
            На Android откройте скачанный APK и установите TelejkaAir. На iPhone
            установите IPA с компьютера, например через{" "}
            <a
              href="https://sideloadly.io/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Sideloadly
            </a>{" "}
            с подписью своего Apple ID.
          </li>
          <li>
            На обоих телефонах включите Bluetooth и разрешите приложению доступ
            к устройствам поблизости.
          </li>
          <li>
            На одном телефоне нажмите «Создать чат», на другом — «Найти рядом».
            Для пары iPhone и Android создайте чат на iPhone. Подтвердите
            сопряжение и примите приглашение.
          </li>
        </ol>
        <p>
          Держите оба приложения открытыми. При отключении сообщения исчезнут.
        </p>
        <p>
          В браузере нет доступа к такому Bluetooth-чату. Можно заранее открыть{" "}
          <a href="/air/index.html">веб-версию</a> на обоих телефонах и без сети
          показывать каждое сообщение отдельным QR-кодом. Чат по Wi-Fi остаётся
          дополнительным вариантом.
        </p>
      </article>
    </main>
  );
}
