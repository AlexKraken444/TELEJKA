type Source = {
  kind: "post" | "comment" | "profile";
  author: string;
  text: string;
  postId?: string;
  date?: string;
  likes?: number;
  commentCount?: number;
  verified?: boolean;
  postCount?: number;
};
type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [];
const str = (v: unknown) => (typeof v === "string" ? v : "");
export class FeedEvidence {
  sources: Source[] = [];
  add(raw: string) {
    let data: Row;
    try {
      data = JSON.parse(raw);
      if (!data || typeof data !== "object") throw Error();
    } catch {
      return "Поиск недоступен. Это не доказательство отсутствия записей.";
    }
    const records: Record<string, unknown>[] = [];
    const add = (kind: Source["kind"], row: Row, postId?: string) => {
      const author = str(row.name);
      if (!author) return;
      const text = str(kind === "profile" ? row.bio : row.body);
      const source: Source = {
        kind,
        author,
        text,
        postId,
        date: str(row.created_at),
      };
      if (kind === "post") {
        if (typeof row.likes === "number") source.likes = row.likes;
        if (typeof row.comments === "number")
          source.commentCount = row.comments;
      }
      if (kind === "profile") {
        if (typeof row.verified === "boolean") source.verified = row.verified;
        if (typeof row.post_count === "number")
          source.postCount = row.post_count;
      }
      const ref = this.sources.push(source);
      records.push({ ...source, ref, total: row.total });
    };
    for (const p of rows(data.profiles)) add("profile", p);
    for (const p of rows(data.posts)) add("post", p, str(p.id));
    // Only dedicated reply search results can support claims about discussions.
    for (const c of rows(data.replies)) add("comment", c, str(c.post_id));
    return JSON.stringify({
      records,
      offset: data.offset,
      oldest: data.oldest,
    });
  }
  verifiedQuotes(
    value: unknown,
    minRef: number,
    commentsOnly: boolean,
    voice: boolean,
  ) {
    if (!Array.isArray(value) || !value.length || value.length > 4) return "";
    const refs: number[] = [];
    for (const entry of value) {
      if (
        !entry ||
        !Number.isInteger(entry.ref) ||
        entry.ref < minRef ||
        typeof entry.quote !== "string" ||
        !entry.quote.trim()
      )
        return "";
      const source = this.sources[entry.ref - 1];
      if (
        !source ||
        source.kind !== entry.kind ||
        (commentsOnly && source.kind !== "comment") ||
        !source.text.slice(0, 500).includes(entry.quote)
      )
        return "";
      refs.push(entry.ref);
    }
    return this.excerpts(refs, commentsOnly, voice);
  }
  excerpts(refs: unknown, commentsOnly: boolean, voice: boolean) {
    const selected = [...new Set(Array.isArray(refs) ? refs : [])].flatMap(
      (ref) => {
        const s = Number.isInteger(ref) ? this.sources[ref - 1] : undefined;
        if (!s?.text.trim() || (commentsOnly && s.kind !== "comment"))
          return [];
        const label = {
          post: "В посте",
          comment: "В комментарии",
          profile: "В профиле",
        }[s.kind];
        const link =
          !voice && s.postId && /^[a-f0-9-]{36}$/i.test(s.postId)
            ? `[${label}](https://telejka.vercel.app/feed?mention=${s.postId})`
            : label;
        return [
          `${link} у ${s.author} — «${s.text.slice(0, 500)}${s.text.length > 500 ? "…" : ""}»`,
        ];
      },
    );
    return [...new Set(selected)].slice(0, 4).join("\n\n");
  }
}
export const mentionsDiscussion = (s: string) =>
  /коммент|комент|коммах|обсужден|под постом|в ответах|comments?|repl(?:y|ies)/iu.test(
    s,
  );
export const aboutFeed = (s: string) =>
  mentionsDiscussion(s) ||
  /тележк[аеиуы]|telejka|@[\p{L}\p{N}_]|(?:кто|что|где|когда|почему|зачем|откуда|правда ли).{0,55}(?:писал|сказал|выложил|заявил|опубликовал|ответил|придумал|удалил|обещал)|подписчик/iu.test(
    s,
  ) ||
  /(?:^|[^\p{L}])(?:пост(?:ы|а|е|ов|ах|ом|ами|у)?|лент[аеуы]|публикаци\p{L}*|мем\p{L}*|профил\p{L}*|пользовател\p{L}*|feed|posts?)(?!\p{L})|feed\?mention=|#[\p{L}\p{N}]+/iu.test(
    s,
  );
