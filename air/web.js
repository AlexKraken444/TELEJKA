import QR from "qrcode";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmBinary from "zxing-wasm/reader/zxing_reader.wasm";
prepareZXingModule({ overrides: { wasmBinary } });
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
  for (const id of ["home", "pair", "chat", "optics"])
    el(id).hidden = id !== page;
  el("exit").hidden = page === "home";
}
function status(text) {
  el("status").textContent = text;
}
function stopCamera() {
  clearInterval(reader);
  reader = null;
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  video.hidden = true;
}
function reset(reason = "") {
  el("copy").hidden = el("manual").hidden = el("retry").hidden = true;
  el("manual").value = el("link").value = "";
  el("fallback").open = false;
  el("fallback").hidden = false;
  el("invitation").hidden = true;
  el("apply").onclick = null;
  el("note").value = el("received").textContent = "";
  el("letter").hidden = el("received").hidden = true;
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
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
    audio: false,
  });
  if (pc !== conn) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  video.hidden = false;
  video.srcObject = stream;
  try {
    const track = stream.getVideoTracks()[0];
    if (track.getCapabilities?.().focusMode?.includes("continuous"))
      void track
        .applyConstraints({ advanced: [{ focusMode: "continuous" }] })
        .catch(() => {});
  } catch {}
  video.muted = true;
  await video.play();
}
const base = location.origin + location.pathname + "#air=";
async function encode(sdp, offer) {
  let bytes = new TextEncoder().encode(sdp),
    format = "R";
  if (window.CompressionStream) {
    const packed = await new Response(
      new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate")),
    ).arrayBuffer();
    if (packed.byteLength < bytes.length) {
      bytes = new Uint8Array(packed);
      format = "Z";
    }
  }
  return (
    base +
    (offer ? "O" : "A") +
    format +
    btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "")
  );
}
async function decode(value, offer) {
  if (value.startsWith(offer ? "Air1:O" : "Air1:A")) return value.slice(6);
  if (!value.startsWith(base + (offer ? "O" : "A")) || value.length > 5000)
    throw Error();
  const packed = value.slice(base.length + 1);
  const bytes = Uint8Array.from(
    atob(packed.slice(1).replaceAll("-", "+").replaceAll("_", "/")),
    (x) => x.charCodeAt(0),
  );
  if (packed[0] === "R") return new TextDecoder().decode(bytes);
  if (packed[0] !== "Z") throw Error();
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += new TextDecoder().decode(value);
    if (text.length > 3000) {
      await reader.cancel();
      throw Error();
    }
  }
}
function copyLink(value) {
  el("copy").hidden = false;
  el("copy").textContent = "Скопировать ссылку";
  el("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(value);
      el("copy").textContent = "Скопировано";
    } catch {
      el("manual").hidden = false;
      el("manual").value = value;
      el("manual").select();
    }
  };
}
function receiveLink(conn, offer) {
  let busy = false;
  const receive = async (value) => {
    if (pc !== conn || busy) return;
    busy = true;
    let sdp;
    try {
      sdp = await decode(value.trim(), offer);
      if (
        sdp.length > 3000 ||
        !/^m=application /m.test(sdp) ||
        /^m=(?!application )/m.test(sdp)
      )
        throw Error();
    } catch {
      busy = false;
      if (pc === conn)
        status(
          offer
            ? "Нужна ссылка создателя чата."
            : "Нужна ответная ссылка второго телефона.",
        );
      return;
    }
    if (pc !== conn) return;
    stopCamera();
    el("fallback").hidden =
      el("scan").hidden =
      el("qr").hidden =
      el("copy").hidden =
      el("manual").hidden =
      el("retry").hidden =
        true;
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
  };
  el("help").textContent = offer
    ? "Попроси создателя чата скопировать ссылку и прислать её тебе."
    : "Вставь ответную ссылку от второго телефона здесь, в исходном окне.";
  el("apply").onclick = () => receive(el("link").value);
  return receive;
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
  if (!sdp.includes("a=candidate:")) {
    reset(
      "Браузер не видит локальную сеть. Разреши доступ к локальной сети и проверь Wi-Fi на обоих телефонах.",
    );
    return;
  }
  const value = await encode(sdp, offer);
  if (pc !== conn) return;
  copyLink(value);
  if (offer) receiveLink(conn, false);
  await QR.toCanvas(el("qr"), value, {
    scale: 8,
    margin: 6,
    errorCorrectionLevel: "L",
  });
  if (pc !== conn) return;
  // Keep the high-resolution bitmap, but let the viewport determine its size.
  video.hidden = true;
  el("qr").removeAttribute("style");
  el("qr").hidden = false;
  el("pair").scrollTop = 0;
  el("scan").hidden = !offer;
  status(
    offer
      ? "Покажи код второму телефону. Когда появится ответ, отсканируй его."
      : "На первом телефоне нажми «Сканировать ответ» и наведи камеру на этот код.",
  );
}
el("optical").onclick = () => {
  reset();
  show("optics");
  status("Передача по QR · без сети");
};
el("encode").onclick = async () => {
  const text = el("note").value.trim();
  if (!text) {
    el("note").focus();
    return;
  }
  await QR.toCanvas(el("letter"), "AirText:" + text, {
    scale: 8,
    margin: 5,
    errorCorrectionLevel: "M",
  });
  el("letter").removeAttribute("style");
  el("letter").hidden = false;
  el("letter").scrollIntoView({ block: "nearest" });
};
el("note").oninput = () => {
  el("letter").hidden = true;
};
el("decode").onclick = () => {
  prepareSound();
  show("pair");
  el("fallback").hidden = true;
  const session = { close() {} };
  pc = session;
  void scan(session, true, true);
};
async function scan(conn, offer, optical = false) {
  el("qr").hidden = el("scan").hidden = true;
  status(
    offer
      ? "Наведи камеру на код создателя чата"
      : "Наведи камеру на ответный код",
  );
  video.hidden = false;
  el("pair").scrollTop = 0;
  if (optical) status("Наведи камеру на QR с текстом");
  const receive = optical
    ? (value) => {
        if (pc !== conn || !value.startsWith("AirText:") || value.length > 168)
          return;
        stopCamera();
        pc = null;
        peer = "QR";
        el("received").textContent = value.slice(8);
        el("received").hidden = false;
        el("letter").hidden = true;
        show("optics");
        status("Сообщение получено");
        void ring().catch(() => {});
      }
    : receiveLink(conn, offer);
  el("copy").hidden = el("manual").hidden = true;
  el("retry").hidden = true;
  try {
    if (!video.srcObject) await camera(conn);
    else await video.play();
  } catch {
    if (pc !== conn) return;
    stopCamera();
    if (optical) {
      reset("Разреши камеру для чтения QR.");
      return;
    }
    status("Камера недоступна. Вставь ссылку или разреши камеру.");
    el("fallback").open = true;
    el("retry").hidden = false;
    el("retry").onclick = () => scan(conn, offer);
    return;
  }
  if (pc !== conn) return;
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  let reading = false,
    frames = 0,
    useWasm = true;
  const loop = (reader = setInterval(async () => {
    if (reading || pc !== conn || reader !== loop) return;
    if (video.paused) {
      void video.play().catch(() => {});
      return;
    }
    if (!video.videoWidth || video.readyState < 2) return;
    reading = true;
    try {
      const w = video.videoWidth,
        h = video.videoHeight;
      const scale = Math.min(1, (++frames % 3 ? 1600 : 960) / Math.max(w, h));
      const width = Math.round(w * scale),
        height = Math.round(h * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.drawImage(video, 0, 0, width, height);
      const frame = ctx.getImageData(0, 0, width, height);
      let code;
      if (useWasm) {
        try {
          code = (
            await readBarcodes(frame, {
              formats: ["QRCode"],
              tryHarder: true,
              tryRotate: true,
              tryInvert: true,
              maxNumberOfSymbols: 1,
            })
          )[0]?.text;
        } catch {
          useWasm = false;
        }
      }
      if (!code && (!useWasm || frames % 3 === 0))
        code = jsQR(frame.data, width, height)?.data;
      if (pc !== conn || reader !== loop) return;
      if (code) {
        if (optical && !code.startsWith("AirText:"))
          status(
            "Это не сообщение. Покажи QR из раздела «Передать текст по QR».",
          );
        else if (!optical && code.startsWith("AirText:"))
          status(
            "Это сообщение. Открой «Прочитать QR» в разделе передачи текста.",
          );
        else await receive(code);
      } else if (frames === 16)
        status(
          "Покажи весь QR с белыми краями. Если он размыт, немного отодвинь телефон.",
        );
    } finally {
      reading = false;
    }
  }, 220));
}
async function start(host, manual = false, invite = "") {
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
  status("Подготовка подключения…");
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
    if (pc !== conn) return;
    if (host) {
      bind(conn.createDataChannel("air"));
      el("scan").onclick = () => scan(conn, false).catch(fail);
      await display(conn, true);
    } else {
      conn.ondatachannel = (e) => {
        if (pc === conn) bind(e.channel);
      };
      if (manual) {
        const receive = receiveLink(conn, true);
        status("Приглашение в чат");
        el("fallback").open = true;
        if (invite) await receive(invite);
      } else await scan(conn, true);
    }
  } catch (e) {
    if (!conn || pc === conn) fail(e);
  }
}
el("paste").onclick = () => start(false, true);
if (location.hash.startsWith("#air=")) {
  const invite = location.href;
  history.replaceState(null, "", location.pathname);
  el("install").open = false;
  if (invite.startsWith(base + "O")) {
    el("invitation").hidden = false;
    el("invitation").onclick = () => start(false, true, invite);
    status("Введи имя и прими приглашение");
  } else {
    status("Скопируй ответ и вставь его в исходном окне создателя чата.");
    el("invitation").hidden = false;
    el("invitation").textContent = "Скопировать ответ";
    el("invitation").onclick = async () => {
      try {
        await navigator.clipboard.writeText(invite);
        status("Ответ скопирован");
      } catch {
        prompt("Скопируй ответ", invite);
      }
    };
  }
}
el("create").onclick = () => start(true);
el("join").onclick = () => start(false);
el("exit").onclick = () => {
  if (!peer || confirm("Закрыть чат и удалить переписку?")) reset();
};
window.addEventListener("pagehide", () => reset());
