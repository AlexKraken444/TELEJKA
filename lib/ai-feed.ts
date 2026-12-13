import { db } from "./db";
import { z } from "zod";

export async function aiFeed(input: unknown, viewer: string) {
  const sql = db();
  const {
    comments,
    postId,
    author,
    topic,
    days,
    mine,
    offset,
    overview,
    oldest,
    from,
    until,
  } = z
    .object({
      comments: z.boolean().default(false),
      postId: z.uuid().optional(),
      author: z.string().trim().max(64).default(""),
      topic: z.string().trim().max(100).default(""),
      overview: z.boolean().default(false),
      oldest: z.boolean().default(false),
      from: z.iso.date().optional(),
      until: z.iso.date().optional(),
      days: z.number().int().min(0).max(3650).default(0),
      mine: z.boolean().default(false),
      offset: z.number().int().min(0).max(2147483647).default(0),
    })
    .parse(input);
  const name = author.replace(/^@/, "").toLowerCase();
  const profiles =
    mine || name
      ? await sql`SELECT (u.name_key=${name}) AS exact,u.name,u.bio,u.verified,(SELECT count(*)::int FROM posts p WHERE p.user_id=u.id) AS post_count
 FROM users u WHERE telejka_can_view(u.id,${viewer}::uuid) AND
 (CASE WHEN ${mine} THEN u.id=${viewer}::uuid ELSE strpos(u.name_key,${name})>0 END)
 ORDER BY (u.name_key=${name}) DESC,u.name LIMIT 5`
      : [];
  const names = profiles.map((u) => u.name);
  if (profiles[0]?.exact) {
    names.splice(1);
    profiles.splice(1);
  }
  if ((mine || name) && !names.length)
    return { profiles: [], posts: [], replies: [] };
  if (comments || postId) {
    const replies =
      await sql`SELECT c.id,c.body,c.created_at,c.edited_at,u.name,p.id AS post_id,
      owner.name AS post_author,left(p.body,220) AS post_excerpt,count(*) OVER()::int AS total
      FROM comments c JOIN users u ON u.id=c.user_id
      JOIN posts p ON p.id=c.post_id JOIN users owner ON owner.id=p.user_id
      WHERE telejka_can_view(p.user_id,${viewer}::uuid) AND telejka_can_view(c.user_id,${viewer}::uuid)
      ${postId ? sql`AND p.id=${postId}::uuid` : sql``}
      ${names.length ? sql`AND u.name IN ${sql(names)}` : sql``}
      ${topic ? sql`AND strpos(lower(c.body),lower(${topic}::text))>0` : sql``}
      ${days ? sql`AND c.created_at>=now()-${days}::int*interval '1 day'` : sql``}
      ${from ? sql`AND c.created_at >= (${from}::date::timestamp AT TIME ZONE 'Europe/Moscow')` : sql``}
      ${until ? sql`AND c.created_at < ((${until}::date+1)::timestamp AT TIME ZONE 'Europe/Moscow')` : sql``}
      ORDER BY (c.created_at,c.id) ${oldest ? sql`ASC` : sql`DESC`} LIMIT 20 OFFSET ${offset}`;
    return { replies, offset, oldest };
  }
  const digest = !name && !mine && !topic && !offset && overview && !oldest;
  const posts = await sql`WITH visible AS (
 SELECT p.id,u.name,p.body,p.created_at,
 (SELECT count(*)::int FROM likes WHERE post_id=p.id) AS likes,
 (SELECT count(*)::int FROM comments WHERE post_id=p.id) AS comments
 FROM posts p JOIN users u ON u.id=p.user_id
 WHERE telejka_can_view(p.user_id,${viewer}::uuid)
 ${digest ? sql`AND NOT u.is_private` : sql``}
 ${names.length ? sql`AND u.name IN ${sql(names)}` : sql``}
 ${days ? sql`AND p.created_at>=now()-${days}::int*interval '1 day'` : sql``}
 ${from ? sql`AND p.created_at >= (${from}::date::timestamp AT TIME ZONE 'Europe/Moscow')` : sql``}
 ${until ? sql`AND p.created_at < ((${until}::date+1)::timestamp AT TIME ZONE 'Europe/Moscow')` : sql``}
 ${topic ? sql`AND strpos(lower(p.body),lower(${topic}::text))>0` : sql``}
 ), ranked AS (
 SELECT *,row_number() OVER(ORDER BY created_at DESC,id DESC) AS recent,
 row_number() OVER(ORDER BY comments*2+likes DESC,created_at DESC,id DESC) AS popular,
 count(*) OVER() AS total FROM visible)
 SELECT id,name,created_at,likes,comments,total::int,left(body,${digest ? 360 : 1100}) AS body,
 COALESCE((SELECT json_agg(sample) FROM (
   SELECT u.name,left(c.body,180) AS excerpt,c.created_at FROM comments c JOIN users u ON u.id=c.user_id
   WHERE c.post_id=ranked.id AND telejka_can_view(c.user_id,${viewer}::uuid)
   ${digest ? sql`AND NOT u.is_private` : sql``}
   ORDER BY c.created_at DESC,c.id DESC LIMIT 2
 ) sample),'[]'::json) AS recent_replies
 FROM ranked WHERE ${!digest} OR recent<=7 OR popular<=4 ORDER BY recent ${oldest ? sql`DESC` : sql`ASC`} LIMIT 12 OFFSET ${offset}`;
  return {
    profiles,
    posts,
    days,
    offset,
    oldest,
    from,
    until,
    asOf: new Date().toISOString(),
  };
}
