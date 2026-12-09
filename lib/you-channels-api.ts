import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "./db";
import { FeatureError } from "./api-error";
export async function youChannelsApi(
  req: NextRequest,
  path: string[],
  input: Record<string, unknown>,
  userId: string,
) {
  if (path[0] !== "you-channels") return;
  const sql = db();
  const json = (v: unknown) =>
    NextResponse.json(v, { headers: { "Cache-Control": "no-store" } });
  if (path.length === 1 && req.method === "GET")
    return json(
      await sql`SELECT u.id,COALESCE(c.name,u.name) name,COALESCE(c.avatar,u.avatar) avatar,u.color FROM you_channel_subscriptions s JOIN users u ON u.id=s.channel_id LEFT JOIN you_channels c ON c.owner_id=u.id WHERE s.user_id=${userId} AND telejka_can_view(u.id,${userId}::uuid) ORDER BY lower(COALESCE(c.name,u.name))`,
    );
  const owner = z.uuid().parse(path[1]);
  const [user] =
    await sql`SELECT * FROM users WHERE id=${owner} AND telejka_can_view(id,${userId}::uuid)`;
  if (!user) throw new FeatureError(404, "Канал недоступен.");
  if (path[2] === "subscribe" && ["POST", "DELETE"].includes(req.method)) {
    if (owner === userId) throw new FeatureError(400, "Это ваш канал.");
    if (req.method === "POST")
      await sql`INSERT INTO you_channel_subscriptions(user_id,channel_id) VALUES(${userId},${owner}) ON CONFLICT DO NOTHING`;
    else
      await sql`DELETE FROM you_channel_subscriptions WHERE user_id=${userId} AND channel_id=${owner}`;
  } else if (req.method === "POST" && path.length === 2) {
    if (owner !== userId)
      throw new FeatureError(403, "Изменять канал может только владелец.");
    const d = z
      .object({
        name: z.string().trim().min(1).max(80),
        description: z.string().trim().max(2000),
        avatar: z
          .string()
          .max(200000)
          .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
          .nullable(),
        color: z.string().regex(/^#[0-9a-f]{6}$/i),
      })
      .parse(input);
    await sql`INSERT INTO you_channels(owner_id,name,description,avatar,color) VALUES(${owner},${d.name},${d.description},${d.avatar},${d.color}) ON CONFLICT(owner_id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,avatar=EXCLUDED.avatar,color=EXCLUDED.color`;
  } else if (req.method !== "GET")
    throw new FeatureError(405, "Метод не поддерживается.");
  const [row] =
    await sql`SELECT u.id,COALESCE(c.name,u.name) name,COALESCE(c.description,u.bio) description,COALESCE(c.avatar,u.avatar) avatar,COALESCE(c.color,'#438458') color,(SELECT count(*)::int FROM you_channel_subscriptions s WHERE s.channel_id=u.id) subscribers,EXISTS(SELECT 1 FROM you_channel_subscriptions s WHERE s.channel_id=u.id AND s.user_id=${userId}) subscribed,(SELECT count(*)::int FROM posts p WHERE p.user_id=u.id AND EXISTS(SELECT 1 FROM jsonb_array_elements(p.attachments) a WHERE a->>'mime' LIKE 'video/%')) videos FROM users u LEFT JOIN you_channels c ON c.owner_id=u.id WHERE u.id=${owner}`;
  return json(row);
}
