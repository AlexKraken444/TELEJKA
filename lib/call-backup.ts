import {
  bytes64,
  from64,
  encryptMessage,
  decryptMessage,
  identityFor,
  type PublicDevice,
  type Envelope,
} from "./crypto-chat";

type Frame = { sound: string; image?: string };
export function backupCall(
  ctx: AudioContext,
  stream: MediaStream,
  id: string,
  user: string,
  deviceId: string,
  peer: PublicDevice,
  exchange: (data: unknown) => Promise<{ seq: number; packet: Envelope }[]>,
  canvas: HTMLCanvasElement | null,
  report: (s: string) => void,
) {
  const source = ctx.createMediaStreamSource(stream),
    processor = ctx.createScriptProcessor(4096, 1, 1);
  const camera = document.createElement("video"),
    snap = document.createElement("canvas");
  if (stream.getVideoTracks().length) {
    camera.muted = true;
    camera.playsInline = true;
    camera.srcObject = stream;
    void camera.play().catch(() => {});
  }
  const identity = identityFor(user);
  let samples: number[] = [],
    phase = 0,
    sum = 0,
    count = 0,
    seq = 0,
    after = 0,
    next = 0,
    closed = false,
    busy = false;
  const playing = new Set<AudioBufferSourceNode>();
  processor.onaudioprocess = (e) => {
    for (const n of e.inputBuffer.getChannelData(0)) {
      sum += n;
      count++;
      phase += 8000;
      if (phase >= ctx.sampleRate) {
        phase -= ctx.sampleRate;
        const x = Math.max(-1, Math.min(1, sum / count));
        samples.push(
          128 +
            Math.round(
              (127 * Math.sign(x) * Math.log1p(255 * Math.abs(x))) /
                Math.log(256),
            ),
        );
        sum = count = 0;
      }
    }
    if (samples.length > 16000) samples = samples.slice(-12000);
  };
  source.connect(processor);
  processor.connect(ctx.destination);
  async function send() {
    if (closed || busy) return;
    busy = true;
    try {
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      const frame: Frame = { sound: bytes64(Uint8Array.from(samples)) };
      samples = [];
      if (
        camera.readyState >= 2 &&
        camera.videoWidth &&
        stream.getVideoTracks()[0]?.enabled
      ) {
        snap.width = 192;
        snap.height = Math.min(
          320,
          Math.round((192 * camera.videoHeight) / camera.videoWidth),
        );
        snap.getContext("2d")?.drawImage(camera, 0, 0, snap.width, snap.height);
        const image = snap.toDataURL("image/jpeg", 0.45);
        if (image.length < 35000) frame.image = image;
      }
      const number = ++seq;
      const packet = await encryptMessage(
        [id, deviceId, number].join(":"),
        frame,
        [peer],
      );
      if (closed) return;
      const rows = await exchange({ deviceId, seq: number, packet, after });
      for (const row of rows) {
        if (closed || row.seq <= after) continue;
        const f = await decryptMessage<Frame>(
          [id, peer.id, row.seq].join(":"),
          row.packet,
          await identity,
        );
        if (closed) return;
        after = row.seq;
        if (canvas) {
          const draw = canvas.getContext("2d");
          if (f.image?.startsWith("data:image/jpeg;base64,")) {
            const image = new Image();
            image.onload = () => {
              if (!closed && after === row.seq) {
                canvas.width = image.width;
                canvas.height = image.height;
                draw?.drawImage(image, 0, 0);
              }
            };
            image.src = f.image;
          } else draw?.clearRect(0, 0, canvas.width, canvas.height);
        }
        if (!f.sound) continue;
        const data = from64(f.sound),
          buf = ctx.createBuffer(1, data.length, 8000),
          out = buf.getChannelData(0);
        data.forEach((v, i) => {
          const y = (v - 128) / 127;
          out[i] = (Math.sign(y) * (256 ** Math.abs(y) - 1)) / 255;
        });
        if (next > ctx.currentTime + 2.5) continue;
        const player = ctx.createBufferSource();
        player.buffer = buf;
        player.connect(ctx.destination);
        playing.add(player);
        player.onended = () => playing.delete(player);
        next = Math.max(next, ctx.currentTime + 0.06);
        player.start(next);
        next += buf.duration;
        report(
          ctx.state === "running"
            ? "Звук поступает · резервный канал"
            : "Нажми «Включить звук»",
        );
      }
    } catch {
      if (!closed) report("Повторяем передачу звука…");
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(send, 950);
  return () => {
    closed = true;
    clearInterval(timer);
    source.disconnect();
    processor.disconnect();
    processor.onaudioprocess = null;
    camera.srcObject = null;
    playing.forEach((p) => p.stop());
  };
}
