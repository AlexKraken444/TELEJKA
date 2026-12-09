import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { parseRange } from "../lib/media-range";
import { parseSubtitles } from "../lib/subtitles";
import { GET } from "../app/api/media/[id]/route";
test("range requests are bounded and support suffixes and invalid offsets", () => {
  assert.deepEqual(parseRange("bytes=0-", 5000000), {
    start: 0,
    end: 1048575,
    partial: true,
  });
  assert.deepEqual(parseRange("bytes=90-99", 100), {
    start: 90,
    end: 99,
    partial: true,
  });
  assert.deepEqual(parseRange("bytes=-10", 100), {
    start: 90,
    end: 99,
    partial: true,
  });
  for (const h of ["bytes=100-", "bytes=8-2", "bytes=-0", "bytes=0-1,4-6", "x"])
    assert.equal(parseRange(h, 100), null);
});
test("manual subtitles parse SRT and WebVTT with bounded timestamps", () => {
  assert.deepEqual(parseSubtitles("1\n00:00:01,000 --> 00:00:03,500\nПривет"), [
    { start: 1, end: 3.5, text: "Привет" },
  ]);
  assert.equal(
    parseSubtitles("WEBVTT\n\n00:01.000 --> 00:03.000\nHello")[0].text,
    "Hello",
  );
  assert.throws(() => parseSubtitles("00:05.000 --> 00:01.000\nBad"));
  assert.throws(() => parseSubtitles("Просто текст без времени"));
});
test("media proxy reads only necessary chunks and preserves authorization", async () => {
  const original = global.fetch;
  const id = "11111111-1111-4111-8111-111111111111";
  let calls: string[] = [];
  let denied = false;
  global.fetch = async (url, init) => {
    const u = String(url);
    calls.push(u);
    assert.equal(
      new Headers(init?.headers).get("cookie"),
      "telejka_session=" + "a".repeat(64),
    );
    if (denied) return new Response(null, { status: 404 });
    if (u.endsWith("/" + id))
      return Response.json({ size: 600000, mime: "video/mp4", chunks: 3 });
    const idx = Number(u.split("/").pop());
    return Response.json({
      data: Buffer.alloc(idx === 2 ? 75712 : 262144, idx + 1).toString(
        "base64",
      ),
    });
  };
  try {
    const request = (range: string, cookie = true) =>
      new NextRequest("https://telejka.test/api/media/" + id + "?scope=you", {
        headers: {
          range,
          ...(cookie ? { cookie: "youtelejka_session=" + "a".repeat(64) } : {}),
        },
      });
    assert.equal(
      (
        await GET(request("bytes=0-9", false), {
          params: Promise.resolve({ id }),
        })
      ).status,
      401,
    );
    const response = await GET(request("bytes=262140-262149"), {
      params: Promise.resolve({ id }),
    });
    assert.equal(response.status, 206);
    assert.equal(
      response.headers.get("content-range"),
      "bytes 262140-262149/600000",
    );
    assert.deepEqual(
      [...new Uint8Array(await response.arrayBuffer())],
      [1, 1, 1, 1, 2, 2, 2, 2, 2, 2],
    );
    assert.equal(calls.length, 3);
    denied = true;
    assert.equal(
      (await GET(request("bytes=0-9"), { params: Promise.resolve({ id }) }))
        .status,
      404,
    );
  } finally {
    global.fetch = original;
  }
});
