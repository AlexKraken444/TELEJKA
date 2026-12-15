import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../app/api/ai/route";
import { FeedEvidence } from "../lib/ai-evidence";

test("comment excerpts cannot use a post, its author or nested preview", () => {
  const e = new FeedEvidence();
  const overview = e.add(
    JSON.stringify({
      posts: [
        {
          name: "Автор",
          body: "Звонков не будет",
          recent_replies: [{ excerpt: "preview" }],
        },
      ],
    }),
  );
  assert.ok(!overview.includes("preview"));
  const replies = e.add(
    JSON.stringify({
      replies: [
        {
          name: "Читатель",
          body: "Когда?",
          post_author: "Автор",
          post_excerpt: "Звонков не будет",
        },
      ],
    }),
  );
  assert.ok(!replies.includes("Звонков"));
  assert.equal(e.excerpts([1, 9], true, false), "");
  assert.equal(
    e.excerpts([1, 2], true, false),
    "В комментарии у Читатель — «Когда?»",
  );
});

test("an invented claim about comments never reaches the chat even when the verifier approves it", async (t) => {
  const old = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "mock";
  t.after(() => {
    if (old === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = old;
  });
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/me")) return Response.json({ id: "evidence-test" });
    if (url.endsWith("/ai-feed"))
      return Response.json({
        posts: [{ name: "Автор", body: "Звонков не будет" }],
      });
    const check = JSON.parse(String(init.body)).response_format;
    return Response.json({
      choices: [
        {
          message: {
            content: check
              ? '{"supported":true,"evidence":[{"ref":1,"kind":"comment","quote":"Звонков не будет"}]}'
              : "В комментариях часто повторяли «Звонков не будет».",
          },
        },
      ],
    });
  });
  const origin = "https://example.test";
  for (const question of [
    "Откуда мем про звонки?",
    "Что писали в комментариях?",
  ]) {
    const res = await POST(
      new NextRequest(origin + "/api/ai", {
        method: "POST",
        headers: {
          origin,
          "Content-Type": "application/json",
          cookie: "telejka_session=" + "b".repeat(64),
        },
        body: JSON.stringify({
          mode: "chat",
          messages: [{ role: "user", content: question }],
        }),
      }),
    );
    const { text } = await res.json();
    assert.doesNotMatch(text, /часто повторяли/);
    assert.match(text, /В посте|Не могу подтвердить|не нашёл подтверждения/);
  }
});

test("a missing search result cannot fall back to the overview or a fabricated quote", () => {
  const e = new FeedEvidence();
  e.add(JSON.stringify({ posts: [{ name: "Аня", body: "Вчера шёл дождь" }] }));
  const first = e.sources.length + 1;
  e.add(JSON.stringify({ posts: [] }));
  const hit = { kind: "post", ref: 1, quote: "шёл дождь" };
  assert.equal(e.verifiedQuotes([hit], first, false, false), "");
  assert.equal(
    e.verifiedQuotes([{ ...hit, quote: "шёл снег" }], 1, false, false),
    "",
  );
  assert.equal(
    e.verifiedQuotes([{ ...hit, kind: "comment" }], 1, true, false),
    "",
  );
  assert.match(e.verifiedQuotes([hit], 1, false, false), /Вчера шёл дождь/);
});
