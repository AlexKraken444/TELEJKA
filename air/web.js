import QR from "qrcode";
import jsQR from "jsqr";
const el = (id) => document.getElementById(id);
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  el("android").hidden = false;
  el("android").onclick = async () => {
    el("android").hidden = true;
    await event.prompt();
  };
});
window.addEventListener("appinstalled", () => {
  el("install").hidden = true;
});
let audio,
  clip,
  current,
  enabled = true;
try {
  enabled = localStorage.getItem("air-sound") !== "off";
} catch {}
function labelSound() {
  el("sound").textContent = enabled ? "Звук включён" : "Звук выключен";
  el("sound").setAttribute("aria-pressed", String(enabled));
}
labelSound();
function prepareSound() {
  if (!enabled) return;
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
    clip ??= fetch("./message.mp3")
      .then((r) => r.arrayBuffer())
      .then((b) => audio.decodeAudioData(b))
      .catch(() => {
        clip = null;
      });
  } catch {}
}
async function ring() {
  const decoded = await clip;
  if (!enabled || !decoded || !peer) return;
  current?.stop();
  current = audio.createBufferSource();
  current.buffer = decoded;
  current.connect(audio.destination);
  current.start();
}
el("sound").onclick = () => {
  enabled = !enabled;
  labelSound();
  if (enabled) prepareSound();
  else current?.stop();
  try {
    localStorage.setItem("air-sound", enabled ? "on" : "off");
  } catch {}
};
const video = el("camera");
if (navigator.standalone || matchMedia("(display-mode: standalone)").matches)
  el("install").hidden = true;
try {
  el("name").value = localStorage.getItem("air-name") || "";
} catch {}
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./offline.js")
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => {
      if (reg.scope === new URL("./", location.href).href)
        el("offline").textContent =
          "Приложение сохранено для работы без интернета.";
    })
    .catch(() => {});
let pc,
  channel,
  reader,
  timer,
  me,
  peer,
  sequence = 0;
const pending = new Map();
function show(page) {
  for (const id of ["home", "pair", "chat"]) el(id).hidden = id !== page;
  el("exit").hidden = page === "home";
}
function status(text) {
  el("status").textContent = text;
}
function stopCamera() {
  clearInterval(reader);
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  video.hidden = true;
}
function reset(reason = "") {
  current?.stop();
  const old = pc;
  pc = null;
  channel = null;
  peer = "";
  clearTimeout(timer);
  stopCamera();
  old?.close();
  el("scan").hidden = el("qr").hidden = true;
  el("log").replaceChildren();
  el("text").value = "";
  pending.clear();
  status("");
  show("home");
  el("error").textContent = reason;
}
function fail(e) {
  reset(
    e.name === "NotAllowedError"
      ? "Разреши доступ к камере в настройках Safari."
      : "Соединение не удалось. Проверьте общую сеть Wi-Fi и разрешение локальной сети. Попробуйте снова.",
  );
}
function message(text, mine) {
  const row = document.createElement("p"),
    time = document.createElement("time");
  row.textContent = text;
  row.className = mine ? "own" : "";
  time.textContent = new Date().toLocaleTimeString("ru", {
    hour: "2-digit",
    minute: "2-digit",
  });
  row.append(time);
  el("log").append(row);
  if (el("log").childElementCount > 300) el("log").firstChild.remove();
  row.scrollIntoView({ block: "end" });
  return time;
}
function bind(c) {
  if (channel || c.label !== "air") {
    c.close();
    return;
  }
  channel = c;
  const hello = () => {
    if (channel === c) c.send(JSON.stringify({ name: me }));
  };
  c.onopen = hello;
  if (c.readyState === "open") hello();
  c.onclose = () => {
    if (c === channel) reset("Собеседник отключился.");
  };
  c.onmessage = ({ data }) => {
    if (c !== channel || typeof data !== "string" || data.length > 12000)
      return;
    try {
      const m = JSON.parse(data);
      if (!peer && typeof m.name === "string" && m.name.trim()) {
        peer = m.name.slice(0, 24);
        clearTimeout(timer);
        stopCamera();
        show("chat");
        status(peer + " · Wi-Fi");
      } else if (
        peer &&
        typeof m.text === "string" &&
        m.text.length <= 1600 &&
        Number.isSafeInteger(m.id)
      ) {
        message(m.text, false);
        void ring().catch(() => {});
        c.send(JSON.stringify({ ack: m.id }));
      } else if (pending.has(m.ack)) {
        pending.get(m.ack).textContent += " ✓";
        pending.delete(m.ack);
      }
    } catch {}
  };
}
document.querySelector("form").onsubmit = (e) => {
  e.preventDefault();
  const text = el("text").value.trim();
  if (!text || channel?.readyState !== "open") return;
  try {
    channel.send(JSON.stringify({ id: ++sequence, text }));
    pending.set(sequence, message(text, true));
    el("text").value = "";
  } catch {
    reset("Связь прервана.");
  }
};
async function camera(conn) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
    audio: false,
  });
  if (pc !== conn) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  video.srcObject = stream;
  video.muted = true;
  await video.play();
}
async function display(conn, offer) {
  status("Создаём код…");
  const desc = offer ? await conn.createOffer() : await conn.createAnswer();
  await conn.setLocalDescription(desc);
  await new Promise((resolve) => {
    const done = () => {
      if (conn.iceGatheringState === "complete") resolve();
    };
    conn.onicegatheringstatechange = done;
    done();
    setTimeout(resolve, 5000);
  });
  if (pc !== conn) return;
  const sdp = conn.localDescription.sdp;
  if (!sdp.includes("a=candidate:")) throw Error();
  await QR.toCanvas(el("qr"), "Air1:" + (offer ? "O" : "A") + sdp, {
    scale: 8,
    margin: 6,
    errorCorrectionLevel: "L",
  });
  if (pc !== conn) return;
  // Keep the high-resolution bitmap, but let the viewport determine its size.
  el("qr").removeAttribute("style");
  el("qr").hidden = false;
  el("scan").hidden = !offer;
  status(
    offer
      ? "Покажи код второму телефону. Когда появится ответ, отсканируй его."
      : "Покажи этот код создателю чата.",
  );
}
async function scan(conn, offer) {
  el("qr").hidden = el("scan").hidden = true;
  status(
    offer
      ? "Наведи камеру на код создателя чата"
      : "Наведи камеру на ответный код",
  );
  video.hidden = false;
  if (!video.srcObject) await camera(conn);
  if (pc !== conn) return;
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  reader = setInterval(async () => {
    if (!video.videoWidth || video.readyState < 2) return;
    const side = Math.min(video.videoWidth, video.videoHeight);
    const size = (canvas.width = canvas.height = Math.min(900, side));
    ctx.drawImage(
      video,
      (video.videoWidth - side) / 2,
      (video.videoHeight - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    const code = jsQR(ctx.getImageData(0, 0, size, size).data, size, size, {
      inversionAttempts: "dontInvert",
    })?.data;
    if (!code?.startsWith(offer ? "Air1:O" : "Air1:A")) return;
    stopCamera();
    const sdp = code.slice(6);
    if (
      sdp.length > 3000 ||
      !/^m=application /m.test(sdp) ||
      /^m=(?!application )/m.test(sdp)
    ) {
      reset("Некорректный код");
      return;
    }
    try {
      status("Подключаемся…");
      await conn.setRemoteDescription({
        type: offer ? "offer" : "answer",
        sdp,
      });
      if (offer && pc === conn) await display(conn, false);
    } catch (e) {
      if (pc === conn) fail(e);
    }
  }, 220);
}
async function start(host) {
  prepareSound();
  me = el("name").value.trim();
  if (!me) {
    el("name").focus();
    el("error").textContent = "Введи имя";
    return;
  }
  try {
    localStorage.setItem("air-name", me);
  } catch {}
  reset();
  show("pair");
  status("Разреши камеру для QR-кода");
  let conn;
  try {
    conn = pc = new RTCPeerConnection({ iceServers: [] });
    conn.onconnectionstatechange = () => {
      if (pc === conn && conn.connectionState === "failed")
        reset(
          "Не удалось установить прямую связь. Проверьте, что Wi-Fi разрешает связь между устройствами.",
        );
    };
    timer = setTimeout(() => reset("Код истёк. Создайте чат заново."), 120000);
    await camera(conn);
    if (pc !== conn) return;
    if (host) {
      bind(conn.createDataChannel("air"));
      el("scan").onclick = () => scan(conn, false).catch(fail);
      await display(conn, true);
    } else {
      conn.ondatachannel = (e) => {
        if (pc === conn) bind(e.channel);
      };
      await scan(conn, true);
    }
  } catch (e) {
    if (!conn || pc === conn) fail(e);
  }
}
el("create").onclick = () => start(true);
el("join").onclick = () => start(false);
el("exit").onclick = () => {
  if (!peer || confirm("Закрыть чат и удалить переписку?")) reset();
};
window.addEventListener("pagehide", () => reset());
