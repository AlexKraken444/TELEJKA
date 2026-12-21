import {resourceFailure} from './resource-error';
import postgres from "postgres";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getDatabaseUrl } from "./database-url";
const globalDb = globalThis as unknown as {
  telejkaSql?: ReturnType<typeof postgres>;
  telejkaSchema?: Promise<void>;
  telejkaPause?: {until:number;error:unknown};
};
export function noteDatabaseFailure(error:unknown){if(resourceFailure(error).quota)globalDb.telejkaPause={until:Date.now()+300000,error};}
export function db() {
  if(globalDb.telejkaPause&&globalDb.telejkaPause.until>Date.now())throw globalDb.telejkaPause.error;
  const url = databaseUrl();
  if (!url) throw new Error("DATABASE_NOT_CONFIGURED");
  return (globalDb.telejkaSql ??= postgres(url, {
    max: process.env.TELEJKA_DB_POOL_SIZE === "1" ? 1 : 3,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  }));
}
export function databaseUrl() {
  return getDatabaseUrl();
}

export function ensureDatabase() {
  if (!globalDb.telejkaSchema) {
    globalDb.telejkaSchema = (async () => {
      const schema = await readFile(
        join(process.cwd(), "db", "schema.sql"),
        "utf8",
      );
      await db().begin(async (tx) => {
        // Serialize first-run setup across concurrent Vercel functions.
        await tx`SELECT pg_advisory_xact_lock(847291063)`;
        await tx.unsafe(schema);
        await tx`CREATE TABLE IF NOT EXISTS telejka_migrations (name text PRIMARY KEY)`;
        const [done] =
          await tx`SELECT 1 FROM telejka_migrations WHERE name='encrypted-media-v1'`;
        if (!done) {
          await tx.unsafe(
            await readFile(join(process.cwd(), "db", "features.sql"), "utf8"),
          );
          await tx`INSERT INTO telejka_migrations(name) VALUES ('encrypted-media-v1')`;
        }
        await tx`CREATE TABLE IF NOT EXISTS profile_music(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,upload_id uuid NOT NULL REFERENCES uploads(id) ON DELETE CASCADE)`;
        if ((await tx`INSERT INTO telejka_migrations(name) VALUES ('large-video-sites-v1') ON CONFLICT DO NOTHING RETURNING name`).length) {
          await tx`ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_size_check, DROP CONSTRAINT IF EXISTS uploads_chunks_check, ADD CONSTRAINT uploads_size_check CHECK(size BETWEEN 1 AND 1073741824), ADD CONSTRAINT uploads_chunks_check CHECK(chunks BETWEEN 1 AND 4096)`;
          await tx`CREATE TABLE maker_ad_reports(ad_id uuid, reporter uuid REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(ad_id, reporter))`;
          await tx`CREATE TABLE maker_sites(slug text PRIMARY KEY,owner_id uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,draft jsonb NOT NULL,live jsonb,updated timestamptz DEFAULT now())`;
        }
        await tx`ALTER TABLE uploads ADD COLUMN IF NOT EXISTS video_data jsonb`;
        await tx.unsafe("CREATE TABLE IF NOT EXISTS music_releases(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,title text NOT NULL,cover_id uuid NOT NULL REFERENCES uploads(id),created_at timestamptz NOT NULL DEFAULT now());CREATE TABLE IF NOT EXISTS music_tracks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),release_id uuid NOT NULL REFERENCES music_releases(id) ON DELETE CASCADE,upload_id uuid NOT NULL UNIQUE REFERENCES uploads(id),title text NOT NULL,position int NOT NULL);CREATE TABLE IF NOT EXISTS music_likes(user_id uuid REFERENCES users(id) ON DELETE CASCADE,track_id uuid REFERENCES music_tracks(id) ON DELETE CASCADE,PRIMARY KEY(user_id,track_id));CREATE TABLE IF NOT EXISTS music_playlists(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,title text NOT NULL,created_at timestamptz DEFAULT now());CREATE TABLE IF NOT EXISTS music_playlist_tracks(playlist_id uuid REFERENCES music_playlists(id) ON DELETE CASCADE,track_id uuid REFERENCES music_tracks(id) ON DELETE CASCADE,added_at timestamptz DEFAULT now(),PRIMARY KEY(playlist_id,track_id));");
        await tx`CREATE TABLE IF NOT EXISTS you_channels(owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,name text NOT NULL,description text NOT NULL DEFAULT '',avatar text,color text NOT NULL DEFAULT '#438458')`;
        await tx`CREATE TABLE IF NOT EXISTS you_channel_subscriptions(user_id uuid REFERENCES users(id) ON DELETE CASCADE,channel_id uuid REFERENCES users(id) ON DELETE CASCADE,PRIMARY KEY(user_id,channel_id))`;
        if((await tx`INSERT INTO telejka_migrations(name) VALUES('unique-handles-v1') ON CONFLICT DO NOTHING RETURNING name`).length){
          await tx`ALTER TABLE users ADD COLUMN handle text UNIQUE`;
          await tx`DO $handles$ DECLARE account record; base text; candidate text; suffix integer;
          BEGIN
            FOR account IN SELECT id,name_key FROM users ORDER BY created_at,id LOOP
              base:=replace(account.name_key,' ','');
              candidate:=base; suffix:=1;
              WHILE EXISTS(SELECT 1 FROM users WHERE handle=candidate) OR
                (suffix>1 AND EXISTS(SELECT 1 FROM users WHERE replace(name_key,' ','')=candidate)) LOOP
                suffix:=suffix+1; candidate:=base||'_'||suffix;
              END LOOP;
              UPDATE users SET handle=candidate WHERE id=account.id;
            END LOOP;
          END $handles$`;
          await tx`ALTER TABLE users ALTER COLUMN handle SET NOT NULL`;
        }
        if((await tx`INSERT INTO telejka_migrations(name) VALUES('registration-terms-v1') ON CONFLICT DO NOTHING RETURNING name`).length){
          await tx`CREATE TABLE telejka_auth.registration_terms(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, version text NOT NULL, accepted_at timestamptz NOT NULL DEFAULT now())`;
        }
        const [callsDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='voice-calls-v1'`;
        if(!callsDone){await tx.unsafe(await readFile(join(process.cwd(),'db','calls.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES ('voice-calls-v1')`;}
        if((await tx`INSERT INTO telejka_migrations(name) VALUES('call-buffer-1') ON CONFLICT DO NOTHING RETURNING name`).length){
          await tx`CREATE UNLOGGED TABLE call_buffer(call_id uuid REFERENCES voice_calls(id) ON DELETE CASCADE, sender uuid NOT NULL, seq integer NOT NULL, packet jsonb NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(call_id,sender,seq))`;
          await tx`CREATE INDEX call_buffer_time ON call_buffer(sent_at)`;
        }
        await tx`ALTER TABLE voice_calls ADD COLUMN IF NOT EXISTS video boolean NOT NULL DEFAULT false`;
        const [pushDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='web-push-v1'`;
        if(!pushDone){await tx.unsafe(await readFile(join(process.cwd(),'db','push.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES ('web-push-v1')`;}
        const [communityDone] =
          await tx`SELECT 1 FROM telejka_migrations WHERE name='community-v1'`;
        const [badgesDone] =
          await tx`SELECT 1 FROM telejka_migrations WHERE name='verification-v1'`;
        if (!badgesDone) {
          await tx`ALTER TABLE users ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false`;
          await tx`UPDATE users SET verified=true WHERE id='5158ea3a-fcb5-44cb-8f29-362b94aa1744'`;
          await tx`INSERT INTO telejka_migrations(name) VALUES ('verification-v1')`;
        }
        if (!communityDone) {
          await tx.unsafe(
            await readFile(join(process.cwd(), "db", "community.sql"), "utf8"),
          );
          await tx`INSERT INTO telejka_migrations(name) VALUES ('community-v1')`;
        }
        const [studioDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='social-studio-v1'`;
        if(!studioDone){await tx.unsafe(await readFile(join(process.cwd(),'db','social-studio.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES ('social-studio-v1')`;}
        const [inlineDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='polls-inline-v1'`;
        if(!inlineDone){await tx.unsafe(await readFile(join(process.cwd(),'db','polls-inline.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES ('polls-inline-v1')`;}
        const [editDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='edit-share-v1'`;if(!editDone){await tx.unsafe(await readFile(join(process.cwd(),'db','edit-share.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('edit-share-v1')`;}
        const [economyDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='economy-v1'`;if(!economyDone){await tx.unsafe(await readFile(join(process.cwd(),'db','economy.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('economy-v1')`;}
        const [plansDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='subscriptions-v1'`;if(!plansDone){await tx.unsafe(await readFile(join(process.cwd(),'db','subscriptions.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('subscriptions-v1')`;}
        const [channelsDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='channels-v1'`;if(!channelsDone){await tx.unsafe(await readFile(join(process.cwd(),'db','channels.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('channels-v1')`;}
        const [refreshDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='channel-refresh-v1'`;if(!refreshDone){await tx.unsafe(await readFile(join(process.cwd(),'db','channel-refresh.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('channel-refresh-v1')`;}
        if((await tx`INSERT INTO telejka_migrations(name) VALUES('mentions-owner-20261212') ON CONFLICT DO NOTHING RETURNING name`).length){
 await tx`CREATE TABLE post_mentions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),recipient uuid REFERENCES users ON DELETE CASCADE,sender uuid REFERENCES users ON DELETE CASCADE,post_id uuid REFERENCES posts ON DELETE CASCADE,comment_id uuid REFERENCES comments ON DELETE CASCADE,created_at timestamptz DEFAULT now(),delivered boolean DEFAULT false)`;
 await tx`CREATE INDEX mentions_inbox ON post_mentions(recipient,created_at DESC)`;
 await tx`INSERT INTO telejka_auth.owner_account(singleton,user_id) SELECT true,id FROM users WHERE name='АлександрПугин' AND id='5158ea3a-fcb5-44cb-8f29-362b94aa1744' ON CONFLICT DO NOTHING`;
 const restored=await tx`UPDATE users SET verified=true,plus_until='9999-12-31',mini_until='9999-12-31' WHERE id=(SELECT user_id FROM telejka_auth.owner_account WHERE singleton) AND replace(name,' ','')='АлександрПугин' RETURNING verified`;
 console.info('OwnerRecoveryDec12',restored.length===1?'confirmed':'unmatched');
 }
 if((await tx`INSERT INTO telejka_migrations(name) VALUES('secondary-admin-20261212') ON CONFLICT DO NOTHING RETURNING name`).length){
 await tx`CREATE TABLE telejka_auth.site_admins(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE)`;
 }
 const [commerceDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='commerce-v1'`;if(!commerceDone){await tx.unsafe(await readFile(join(process.cwd(),'db','commerce.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('commerce-v1')`;}
        const [videoDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='video-discounts-v1'`;if(!videoDone){await tx.unsafe(await readFile(join(process.cwd(),'db','video-discounts.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('video-discounts-v1')`;}
        await tx`CREATE TABLE IF NOT EXISTS message_pins(conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,message_id uuid PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,pinned_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now())`;
        await tx`CREATE INDEX IF NOT EXISTS message_pins_chat_idx ON message_pins(conversation_id,created_at DESC)`;
        const [gifDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='gif-library-v1'`;if(!gifDone){await tx.unsafe(await readFile(join(process.cwd(),'db','gif-library.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('gif-library-v1')`;}
        const [streamsDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='streams-v1'`;if(!streamsDone){await tx.unsafe(await readFile(join(process.cwd(),'db','streams.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('streams-v1')`;}
        const [presenceDone]=await tx`SELECT 1 FROM telejka_migrations WHERE name='presence-v1'`;if(!presenceDone){await tx.unsafe(await readFile(join(process.cwd(),'db','presence.sql'),'utf8'));await tx`INSERT INTO telejka_migrations(name) VALUES('presence-v1')`;}
      });
    })().catch((error) => {
      noteDatabaseFailure(error);
      globalDb.telejkaSchema = undefined;
      throw error;
    });
  }
  return globalDb.telejkaSchema;
}
