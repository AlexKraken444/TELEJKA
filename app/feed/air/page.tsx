import {
  ArrowLeft,
  Wifi,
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
          <Wifi size={18} /> Wi-Fi
        </span>
      </nav>
      <section>
        <div>
          <strong>IPHONE + ANDROID</strong>
          <h1>
            Telejka<span>Air</span>
          </h1>
          <p>
            Общайтесь между двумя Android, двумя iPhone или iPhone и Android.
            Нужна общая сеть Wi-Fi. Установка прямо из браузера без компьютера.
          </p>
          <a className="air-download" href="/air/index.html">
            <Download size={20} />
            Открыть веб-приложение
          </a>
          <small>
            В Safari нажмите «Поделиться» → «На экран Домой» → «Добавить». На
            Android в меню Chrome выберите «Установить приложение» или «Добавить
            на главный экран». Для Bluetooth нужна отдельная версия ниже.
          </small>
        </div>
        <aside aria-label="Пример переписки">
          <div>
            <Radio size={30} />
            <b>
              Саша<small>Wi-Fi · рядом</small>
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
        <h2>Версия для Bluetooth</h2>
        <p>
          Для этой версии нужен компьютер и подпись. Она работает между двумя
          iPhone с установленным IPA.
        </p>
        <a
          className="air-download"
          href="https://github.com/AlexKraken444/TELEJKA/releases/download/air-ios/TelejkaAir.ipa"
        >
          Скачать IPA для Bluetooth
        </a>
        <ol>
          <li>
            Скачайте IPA на компьютер. Установите приложение на каждый iPhone,
            например через{" "}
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
            Включите Bluetooth, откройте TelejkaAir на обоих телефонах и
            разрешите доступ к Bluetooth. Введите имена.
          </li>
          <li>
            На одном iPhone нажмите «Создать чат». На другом выберите «Найти
            рядом» и найдите название с тем же номером. Подтвердите подключение.
          </li>
        </ol>
        <p>
          Оставьте приложение открытым на обоих телефонах. После отключения
          переписка исчезнет.
        </p>
      </article>
    </main>
  );
}
