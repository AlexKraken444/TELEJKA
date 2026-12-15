import {fetchSessionUser} from "./session-user";
import { canManageVerification } from "./verification";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { db, databaseUrl, ensureDatabase } from "./db";
export const COOKIE = "telejka_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 365;
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  await db()`INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (${hashToken(token)}, ${userId}, ${new Date(Date.now() + SESSION_SECONDS * 1000)})`;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}
export async function currentUser(includeAvatar=true) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  if (!databaseUrl()) return fetchSessionUser(token);
  await ensureDatabase();
  const [user] =
    await db()`SELECT telejka_medals(u.id) medals, u.id, u.name, u.handle, u.bio, CASE WHEN ${includeAvatar} THEN u.avatar ELSE NULL END avatar, u.color, u.verified, u.mini_until, COALESCE(u.mini_until>now(),false) mini_active, u.plus_until, COALESCE(u.plus_until>now(),false) plus_active, CASE WHEN u.plus_until>now() THEN u.name_color END name_color,u.is_private, u.created_at FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now()`;
  return user
    ? {
        ...user,
        id: String(user.id),
        can_manage_verification: await canManageVerification(user.id),
      }
    : null;
}
