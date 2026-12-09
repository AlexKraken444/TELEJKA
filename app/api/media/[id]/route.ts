import { NextRequest, NextResponse } from "next/server";
import { parseRange } from "@/lib/media-range";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  if (!/^[a-f0-9-]{36}$/i.test(id))
    return new NextResponse(null, { status: 404 });
  const scope = req.nextUrl.searchParams.get("scope");
  const cookie =
    scope === "you"
      ? "youtelejka_session"
      : scope === "music"
        ? "telejka_music_session"
        : "telejka_session";
  const token = req.cookies.get(cookie)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token))
    return new NextResponse(null, { status: 401 });
  const backend = "https://1234news.vercel.app/api/telejka/uploads/" + id;
  async function get(suffix = "") {
    return fetch(backend + suffix, {
      headers: { cookie: "telejka_session=" + token },
      cache: "no-store",
      redirect: "error",
      signal: req.signal,
    });
  }
  try {
    const meta = await get();
    if (!meta.ok) return new NextResponse(null, { status: meta.status });
    const info = await meta.json();
    if (
      ![
        "video/mp4",
        "video/webm",
        "video/ogg",
        "video/quicktime",
        "audio/mpeg",
        "audio/mp4",
        "audio/ogg",
        "audio/wav",
        "audio/x-wav",
        "audio/webm",
      ].includes(info.mime)
    )
      return new NextResponse(null, { status: 415 });
    const range = parseRange(req.headers.get("range"), info.size);
    if (!range)
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${info.size}` },
      });
    const { start, end, partial } = range;
    let position = start,
      cancelled = false;
    const stream = new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          try {
            if (cancelled || req.signal.aborted) {
              controller.close();
              return;
            }
            const index = Math.floor(position / 262144),
              response = await get("/" + index);
            if (!response.ok) throw Error("Media unavailable");
            const chunk = Buffer.from((await response.json()).data, "base64");
            const offset = position % 262144,
              length = Math.min(chunk.length - offset, end - position + 1);
            if (length <= 0) throw Error("Missing media bytes");
            controller.enqueue(
              new Uint8Array(chunk.subarray(offset, offset + length)),
            );
            position += length;
            if (position > end) controller.close();
          } catch (e) {
            if (!cancelled) controller.error(e);
          }
        },
        cancel() {
          cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    return new NextResponse(stream, {
      status: partial ? 206 : 200,
      headers: {
        "Content-Type": info.mime,
        "Content-Length": String(end - start + 1),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        ...(partial
          ? { "Content-Range": `bytes ${start}-${end}/${info.size}` }
          : {}),
      },
    });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}
export async function HEAD(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const response = await GET(req, ctx);
  await response.body?.cancel();
  return new NextResponse(null, {
    status: response.status,
    headers: response.headers,
  });
}
