import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../app/api/ai/route";

test("AI photo and voice requests require a session and use separate formats", async (t) => {
  const key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "mock";
  t.after(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
  });
  const origin = "https://example.test";
  const send = (body: string, type = "application/json", auth = true) =>
    POST(
      new NextRequest(origin + "/api/ai", {
        method: "POST",
        headers: {
          origin,
          "content-type": type,
          cookie: auth ? "telejka_session=" + "a".repeat(64) : "",
        },
        body,
      }),
    );
  let search = false;
  let payload: any, audio: FormData | undefined;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/ai-feed"))
      return Response.json({
        posts: [
          {
            name: "Александр Пугин 2",
            id: "demo",
            body: JSON.parse(String(init.body)).author
              ? "search result"
              : "feed marker",
          },
        ],
      });
    if (url.endsWith("/me")) return Response.json({ id: "demo" });
    if (url.endsWith("/transcriptions")) {
      audio = init.body as FormData;
      return Response.json({ text: "Hello" });
    }
    payload = JSON.parse(String(init.body));
    if (search && payload.tools)
      return Response.json({
        choices: [
          {
            message: {
              tool_calls: [
                {
                  id: "one",
                  type: "function",
                  function: {
                    name: "search_telejka",
                    arguments: JSON.stringify({ author: "Alice" }),
                  },
                },
              ],
            },
          },
        ],
      });
    return Response.json({
      choices: [{ message: { content: "Description" } }],
    });
  });
  const image = "data:image/jpeg;base64,/9j/AAAA";
  const chat = {
    mode: "chat",
    messages: [{ role: "user", content: "What is this?" }],
    image,
  };
  assert.equal((await send("abc", "audio/webm", false)).status, 401);
  assert.equal(
    (
      await send(
        JSON.stringify({ ...chat, image: "https://example.test/image.jpg" }),
      )
    ).status,
    400,
  );
  assert.equal((await send(JSON.stringify(chat))).status, 200);
  assert.equal(payload.messages.at(-1).content[1].image_url.url, image);
  assert.equal(
    payload.messages.at(-1).content[0].text,
    chat.messages[0].content,
  );
  assert.deepEqual(await (await send("recording", "audio/mp4")).json(), {
    text: "Hello",
  });
  assert.equal((audio?.get("file") as File).type, "audio/mp4");
  assert.equal(
    (await send(JSON.stringify({ ...chat, image: undefined, voice: true })))
      .status,
    200,
  );
  assert.equal(payload.messages.at(-1).content, chat.messages[0].content);
  assert.ok(JSON.stringify(payload.messages).includes("feed marker"));
  const latest = {
    mode: "chat",
    messages: [{ role: "user", content: "а что последнее в ленте написано?" }],
  };
  assert.equal(
    (await (await send(JSON.stringify(latest))).json()).text,
    "Александр Пугин 2 [пишет](https://telejka.vercel.app/feed?mention=demo) «feed marker»",
  );
  assert.equal(
    (await (await send(JSON.stringify({ ...latest, voice: true }))).json())
      .text,
    "Александр Пугин 2 пишет «feed marker»",
  );
  search = true;
  assert.equal(
    (await send(JSON.stringify({ ...chat, image: undefined }))).status,
    200,
  );
  assert.equal(payload.messages.at(-1).role, "tool");
  assert.match(payload.messages.at(-1).content, /search result/);
});
