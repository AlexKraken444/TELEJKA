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
  const queries: Record<string, unknown>[] = [];
  let payload: any, audio: FormData | undefined;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/ai-feed")) queries.push(JSON.parse(String(init.body)));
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
    const sent=JSON.parse(String(init.body));
    if(sent.response_format?.type==="json_object")return Response.json({choices:[{message:{content:JSON.stringify({valid:true,refs:[1]})}}]});
    payload = sent;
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
  for (const voice of [false, true]) {
    const response = await send(JSON.stringify({ ...latest, voice }));
    assert.match((await response.json()).text, /feed marker/);
    assert.deepEqual(payload.messages.at(-1), latest.messages[0]);
    assert.match(payload.messages[0].content, /личном чате/);
    if (voice) assert.match(payload.messages[0].content, /вслух/);
  }
  const dialogue = [
    { role: "user", content: "Я закончил трек" },
    { role: "assistant", content: "Как назвал?" },
    { role: "user", content: "Пока не знаю, есть идеи?" },
  ];
  await send(JSON.stringify({ mode: "chat", messages: dialogue }));
  assert.deepEqual(payload.messages.slice(-3), dialogue);
  assert.match(payload.messages[0].content, /личном чате/);
  assert.ok(queries.every((q) => q.days === 0));
  assert.ok(queries.some((q) => q.overview));
  search = true;
  assert.equal(
    (await send(JSON.stringify({ ...chat, image: undefined }))).status,
    200,
  );
  assert.equal(payload.messages.at(-1).role, "tool");
  assert.match(payload.messages.at(-1).content, /search result/);
});
