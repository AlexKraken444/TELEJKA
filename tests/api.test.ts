
import {videoDiscountsFlow} from './video-discounts-flow';
import {commerceFlow} from './commerce-flow';
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import {
  encryptMessage,
  decryptMessage,
  type DeviceIdentity,
  type PublicDevice,
} from "../lib/crypto-chat";
const origin = "http://localhost:3101";
test(
  "full API flow: persistent auth, feed, comments, private chats and groups",
  { timeout: 120000 },
  async (t) => {
    const db = await PGlite.create();
    await db.exec(
      await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"),
    );
    await db.query(
      "INSERT INTO users(name,name_key,password_hash,color) VALUES ('До обновления','до обновления',$1,'#d8efac')",
      [await bcrypt.hash("legacy-password-123", 12)],
    );
    const socket = new PGLiteSocketServer({
      db,
      port: 5434,
      host: "127.0.0.1",
    });
    await socket.start();
    let output = "";
    const server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", ...(process.env.TELEJKA_TEST_DEV ? ["dev", "--webpack"] : ["start"]), "-p", "3101", "-H", "localhost"],
      {
        env: {
          ...process.env,
          DATABASE_URL: "",
          POSTGRES_URL: "",
          POSTGRES_URL_NON_POOLING: "",
          NEON_DATABASE_URL:
            "postgresql://postgres:postgres@127.0.0.1:5434/postgres",
          NODE_ENV: process.env.TELEJKA_TEST_DEV ? "development" : "production",
          TELEJKA_DB_POOL_SIZE: "1",
        },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    server.stdout.on("data", (chunk) => (output += chunk));
    server.stderr.on("data", (chunk) => (output += chunk));
    t.after(async () => {
      server.kill();
      await new Promise<void>((resolve) => {
        if (server.exitCode !== null) resolve();
        else server.once("exit", () => resolve());
      });
      await socket.stop();
      await db.close();
    });
    let ready = false;
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch(origin + "/register")).ok) {
          ready = true;
          break;
        }
      } catch (error) { if (i === 59) output += String(error); }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert.ok(ready, output);
    async function request(
      path: string,
      method = "GET",
      data?: unknown,
      cookie = "",
    ) {
      const res = await fetch(`${origin}/api/${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          Cookie: cookie,
        },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      return {
        status: res.status,
        body: await res.json(),
        cookie: res.headers.get("set-cookie") || "",
      };
    }
    const accounts: { id: string; cookie: string }[] = [];
    assert.equal(
      (
        await request("auth/login", "POST", {
          name: "До обновления",
          password: "legacy-password-123",
        })
      ).status,
      200,
      "Existing hashes must migrate without resetting passwords",
    );
    const acceptance={acceptedTerms:true,legalVersion:"1.1"};
    for (const flags of [{},{...acceptance,acceptedTerms:false},{...acceptance,acceptedTerms:"true"},{...acceptance,legalVersion:"1.0"}]){
      const denied=await request("auth/register","POST",{name:"Алиса",handle:"алиса",password:"test-password-123",...flags});
      assert.equal(denied.status,400);
    }
    for (const name of ["Алиса", "Борис", "Вера", "Глеб"]) {
      const res = await request("auth/register", "POST", {...acceptance,
        name,handle:name==="Борис"?"@КлонСиницыГигачад":name,
        password: "test-password-123",
        bio: "Тестовый профиль",
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.match(res.cookie, /HttpOnly/i);
      if (!process.env.TELEJKA_TEST_DEV) assert.match(res.cookie, /Secure/i);
      assert.match(res.cookie, /Max-Age=31536000/i);
      accounts.push({ id: res.body.id, cookie: res.cookie.split(";")[0] });
    }
    const [alice, bob, vera, outsider] = accounts;
    assert.equal((await db.query<{n:number}>("SELECT count(*)::int AS n FROM telejka_auth.registration_terms WHERE version='1.1' AND accepted_at IS NOT NULL")).rows[0].n,4);
    assert.equal((await request('auth/register','POST',{...acceptance,name:'Занятый ник',handle:'клонсиницыгигачад',password:'test-password-123'})).status,409);
    assert.equal((await request('users?exact=1&q='+encodeURIComponent("дообновления"),'GET',undefined,alice.cookie)).body[0].name,"До обновления");
    const matchByMention=await request('users?exact=1&q='+encodeURIComponent("клонсиницыгигачад"),'GET',undefined,alice.cookie);
    assert.equal(matchByMention.body[0].id,bob.id);
    const mentionPost=await request('posts','POST',{body:'@клонсиницыгигачад @КлонСиницыГигачад привет'},alice.cookie);
    assert.equal(mentionPost.status,201);
    await db.query("UPDATE posts SET created_at='2024-01-03T22:00:00Z' WHERE id=$1",[mentionPost.body.id])
    const archive=async(params:object)=>(await request("ai-feed","POST",params,bob.cookie)).body.posts
    assert.ok((await archive({overview:true})).some((p:any)=>p.id===mentionPost.body.id))
    assert.equal((await archive({oldest:true}))[0].id,mentionPost.body.id)
    assert.equal((await archive({from:'2024-01-04',until:'2024-01-04'}))[0].id,mentionPost.body.id)
    assert.ok(!(await archive({days:7})).some((p:any)=>p.id===mentionPost.body.id))
    await db.query("UPDATE posts SET created_at=now() WHERE id=$1",[mentionPost.body.id])
    assert.equal((await request('notifications','POST',{},bob.cookie)).body.filter((n:any)=>n.post_id===mentionPost.body.id).length,1);
    assert.equal((await request('notifications','POST',{},bob.cookie)).body.length,0);
    const commentMention=await request('posts/'+mentionPost.body.id+'/comments','POST',{body:'Привет @клонсиницыгигачад'},alice.cookie);
    assert.ok(commentMention.status<300);
    const replies=async(cookie:string,params:object)=>(await request("ai-feed","POST",{comments:true,...params},cookie)).body.replies
    const thread=await replies(bob.cookie,{postId:mentionPost.body.id})
    assert.equal(thread[0].name,"Алиса")
    assert.equal(thread[0].body,"Привет @клонсиницыгигачад")
    assert.equal((await archive({overview:true}))[0].recent_replies[0].excerpt,thread[0].body)
    assert.equal((await replies(bob.cookie,{author:"Алиса",topic:"клонсиницыгигачад"}))[0].post_id,mentionPost.body.id)
    assert.deepEqual(await replies(bob.cookie,{postId:mentionPost.body.id,offset:20}),[])

    assert.ok((await request('notifications','POST',{},bob.cookie)).body.some((n:any)=>n.comment_id&&n.post_id===mentionPost.body.id));
    await request('posts/'+mentionPost.body.id,'DELETE',undefined,alice.cookie);
    const channelData={name:'Канал Алисы',description:'Видео об искусстве',avatar:null,color:'#438458'};
    assert.equal((await request('you-channels/'+alice.id,'POST',channelData,bob.cookie)).status,403);
    assert.equal((await request('you-channels/'+alice.id,'POST',channelData,alice.cookie)).body.name,'Канал Алисы');
    const channelSub=await request('you-channels/'+alice.id+'/subscribe','POST',{},bob.cookie);
    assert.equal(channelSub.status,200,JSON.stringify(channelSub.body));assert.equal(channelSub.body.subscribers,1);
    assert.equal((await request('you-channels/'+alice.id+'/subscribe','POST',{},bob.cookie)).body.subscribers,1);
    assert.equal((await request('you-channels','GET',undefined,bob.cookie)).body[0].name,'Канал Алисы');
    assert.equal((await request('you-channels/'+alice.id+'/subscribe','DELETE',{},bob.cookie)).body.subscribers,0);

    // MUSIC releases and playlists use the same authenticated users.
    const musicFiles=[];
    for(const mime of ['image/png','audio/mpeg','audio/mpeg']){
      const f=await db.query("INSERT INTO uploads(owner_id,name,mime,size,chunks,ready,published) VALUES($1,'music fixture',$2,10,1,true,false) RETURNING id",[alice.id,mime]);
      musicFiles.push((f.rows[0] as {id:string}).id);
    }
    assert.equal((await request('music/releases','POST',{title:'Album',tracks:[]},alice.cookie)).status,400);
    const releaseInput={title:'Album',cover:musicFiles[0],tracks:[{title:'First',uploadId:musicFiles[1]},{title:'Second',uploadId:musicFiles[2]}]};
    assert.equal((await request('music/releases','POST',releaseInput,bob.cookie)).status,400);
    const releaseResult=await request('music/releases','POST',releaseInput,alice.cookie);
    assert.equal(releaseResult.status,200,JSON.stringify(releaseResult.body));
    assert.equal((await request('music/releases','POST',releaseInput,alice.cookie)).status,400);
    const musicRows=await request('music/tracks','GET',undefined,bob.cookie);
    assert.equal(musicRows.status,200,JSON.stringify(musicRows.body));
    assert.deepEqual(musicRows.body.map((x:{title:string})=>x.title),['First','Second']);
    const songId=musicRows.body[0].id;
    assert.equal((await request('music/tracks/'+songId,'GET',undefined,bob.cookie)).body[0].title,'First');
    assert.equal((await request('music/tracks/'+songId+'/like','POST',{},bob.cookie)).status,200);
    assert.equal((await request('music/tracks?liked=true','GET',undefined,bob.cookie)).body.length,1);
    const playlistResult=await request('music/playlists','POST',{title:'Favourites'},bob.cookie);
    assert.equal(playlistResult.status,200);
    const playlistPath='music/playlists/'+playlistResult.body.id;
    assert.equal((await request(playlistPath+'/'+songId,'POST',{},alice.cookie)).status,404);
    assert.equal((await request(playlistPath+'/'+songId,'POST',{},bob.cookie)).status,200);
    assert.equal((await request(playlistPath,'GET',undefined,bob.cookie)).body[0].track_id,songId);
    assert.equal((await request(playlistPath+'/'+songId,'DELETE',{},bob.cookie)).status,200);
    assert.equal((await request(playlistPath,'GET',undefined,bob.cookie)).body.length,0);

    assert.equal((await request('follows/'+bob.id,'POST',{},alice.cookie)).body.followers,1);
    assert.equal((await request('follows/'+bob.id,'POST',{},alice.cookie)).body.followers,1);
    assert.equal((await request('follows/'+alice.id,'POST',{},alice.cookie)).status,400);
    assert.equal((await request('follows/'+bob.id,'DELETE',{},alice.cookie)).body.followers,0);
    const poll=await request('polls','POST',{payload:{question:'Выбор?',options:['Да','Нет']}},alice.cookie);
    assert.equal(poll.status,200,JSON.stringify(poll.body));
    assert.equal((await request('polls/'+poll.body.id,'POST',{choice:2},bob.cookie)).status,400);
    assert.equal((await request('polls/'+poll.body.id,'POST',{choice:0},bob.cookie)).status,200);
    await request('polls/'+poll.body.id,'POST',{choice:1},bob.cookie);
    const pollList=await request('polls','GET',undefined,bob.cookie);
    assert.deepEqual(pollList.body[0].counts,{'1':1});
    assert.equal(pollList.body[0].choice,1);
    assert.equal((await request('posts','GET',undefined,bob.cookie)).body[0].poll_id,poll.body.id);
    assert.equal((await request('posts/'+poll.body.id,'DELETE',{},alice.cookie)).status,200);
    assert.equal((await request('polls/'+poll.body.id,'GET',undefined,alice.cookie)).status,404);
    assert.equal((await request('studio','POST',{config:{}},alice.cookie)).status,403);
    assert.equal((await request('studio/unlock','POST',{password:'anything'},alice.cookie)).status,403);

    for (const name of [" АЛИСА ", "Алиса"]) {
      const duplicate = await request("auth/register", "POST", {...acceptance,
        name,handle:"unique_name",
        password: "other-password-123",
      });
      assert.equal(duplicate.status, 409);
      assert.match(duplicate.body.error, /имя уже занято/i);
    }
    assert.equal(
      (
        await request("auth/register", "POST", {...acceptance,
          name: "алиса",handle:"unique_name",
          password: "test-password-123",
        })
      ).status,
      409,
    );
    assert.equal((await request("me")).status, 401);
    assert.equal(
      (await request("me", "GET", undefined, alice.cookie)).body.name,
      "Алиса",
    );
    assert.equal(
      (
        await request("auth/login", "POST", {
          name: "АЛИСА",
          password: "wrong-password",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request("auth/login", "POST", {
          name: "АЛИСА",
          password: "test-password-123",
        })
      ).status,
      200,
    );
    const userRows = await db.query<{ password_hash: string }>(
      "SELECT password_hash FROM telejka_auth.credentials",
    );
    assert.ok(
      userRows.rows.every((row) => row.password_hash.startsWith("$2b$")),
    );
    const post = await request(
      "posts",
      "POST",
      { body: "Привет, TELEJKA! #Привет #привет #NextJS" },
      alice.cookie,
    );
    assert.equal(post.status, 201);
    assert.equal((await request('posts/'+post.body.id,'PATCH',{body:'чужая правка'},bob.cookie)).status,404);
    const editText='Привет, TELEJKA! #Привет #привет #NextJS';
    assert.equal((await request('posts/'+post.body.id,'PATCH',{body:editText},alice.cookie)).status,200);
    assert.ok((await request('posts/'+post.body.id,'GET',undefined,bob.cookie)).body.edited_at);
    const repost=await request('posts/'+post.body.id+'/repost','POST',{},bob.cookie);assert.equal(repost.status,201,JSON.stringify(repost.body));
    assert.equal((await request('posts/'+repost.body.id,'GET',undefined,bob.cookie)).body.repost_id,post.body.id);
    await request('posts/'+repost.body.id,'DELETE',{},bob.cookie);
    const profile = await request(
      `users/${alice.id}`,
      "GET",
      undefined,
      bob.cookie,
    );
    assert.equal(profile.status, 200);
    assert.equal(profile.body.name, "Алиса");
    assert.equal(profile.body.post_count, 1);
    assert.equal(profile.body.password_hash, undefined);
    assert.equal(
      (await request(`posts?author=${alice.id}`, "GET", undefined, bob.cookie))
        .body.length,
      1,
    );
    assert.equal(
      (await request(`posts?author=${bob.id}`, "GET", undefined, alice.cookie))
        .body.length,
      0,
    );
    assert.equal(
      (
        await request(
          `users/${crypto.randomUUID()}`,
          "GET",
          undefined,
          bob.cookie,
        )
      ).status,
      404,
    );
    assert.equal((await request(`users/${alice.id}`)).status, 401);
    const tagged=await request('hashtag?tag=nextjs','GET',undefined,bob.cookie);
    assert.equal(tagged.status,200,JSON.stringify(tagged.body));assert.equal(tagged.body.total,1);assert.equal(tagged.body.posts[0].id,post.body.id);
    assert.equal((await request('hashtag?tag=missing','GET',undefined,bob.cookie)).body.total,0);
    assert.equal((await request('presence','POST',{},alice.cookie)).status,200);
    assert.ok((await request('presence','POST',{},bob.cookie)).body.some((r:any)=>r.user_id===alice.id));
    const trends = await request("hashtags", "GET", undefined, alice.cookie);
    assert.equal(trends.status, 200);
    assert.deepEqual(trends.body, [
      { tag: "nextjs", posts: 1 },
      { tag: "привет", posts: 1 },
    ]);
    assert.equal(
      (
        await request(
          `posts/${post.body.id}/comments`,
          "POST",
          { body: "Привет!" },
          bob.cookie,
        )
      ).status,
      201,
    );
    await request(
      `posts/${post.body.id}/like`,
      "POST",
      { liked: true },
      bob.cookie,
    );
    await request(
      `posts/${post.body.id}/like`,
      "POST",
      { liked: true },
      bob.cookie,
    );
    const feed = await request("posts", "GET", undefined, bob.cookie);
    assert.equal(feed.body[0].likes, 1);
    assert.equal(feed.body[0].comments, 1);
    assert.equal(feed.body[0].liked, true);
    assert.equal(
      (await request(`posts/${post.body.id}`, "DELETE", undefined, bob.cookie))
        .status,
      404,
    );
    const identities: DeviceIdentity[] = [];
    const devices: PublicDevice[] = [];
    for (const account of accounts) {
      const pair = await crypto.subtle.generateKey(
        {
          name: "RSA-OAEP",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
        true,
        ["encrypt", "decrypt"],
      );
      const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey),
        id = crypto.randomUUID();
      identities.push({
        id,
        userId: account.id,
        privateKey: pair.privateKey,
        publicKey,
      });
      devices.push({ id, user_id: account.id, public_key: publicKey });
      assert.equal(
        (await request("devices", "POST", { id, publicKey }, account.cookie))
          .status,
        200,
      );
    }
    assert.equal(
      (await db.query("SELECT id FROM users WHERE password_hash IS NOT NULL"))
        .rows.length,
      0,
    );
    const direct = await request(
      "chats",
      "POST",
      { userIds: [bob.id], isGroup: false },
      alice.cookie,
    );
    assert.equal(direct.status, 201, JSON.stringify(direct.body));
    const reverse = await request(
      "chats",
      "POST",
      { userIds: [alice.id], isGroup: false },
      bob.cookie,
    );
    assert.equal(reverse.body.id, direct.body.id);
    assert.equal((await request('chats/'+direct.body.id+'/presence','POST',{state:'typing'},alice.cookie)).status,200);
    assert.equal((await request('chats/'+direct.body.id+'/presence','GET',undefined,bob.cookie)).body[0].state,'typing');
    assert.equal((await request('chats/'+direct.body.id+'/presence','GET',undefined,outsider.cookie)).status,404);
    await request('chats/'+direct.body.id+'/presence','POST',{state:'uploading'},alice.cookie);
    assert.equal((await request('chats/'+direct.body.id+'/presence','GET',undefined,bob.cookie)).body[0].state,'uploading');
    await request('chats/'+direct.body.id+'/presence','POST',{state:'idle'},alice.cookie);
    assert.deepEqual((await request('chats/'+direct.body.id+'/presence','GET',undefined,bob.cookie)).body,[]);
    const encryptedPoll=await encryptMessage(direct.body.id,{question:'Private poll',options:['One','Two']},devices.slice(0,2));
    const cp=await request('polls?chat='+direct.body.id,'POST',{payload:encryptedPoll,optionCount:2},alice.cookie);
    assert.equal(cp.status,200,JSON.stringify(cp.body));
    assert.equal((await request('polls?chat='+direct.body.id,'GET',undefined,outsider.cookie)).status,404);
    assert.equal((await request('polls/'+cp.body.id,'POST',{choice:0},outsider.cookie)).status,404);
    assert.equal((await request('polls/'+cp.body.id,'POST',{choice:0},bob.cookie)).status,200);
    assert.deepEqual((await request('polls?chat='+direct.body.id,'GET',undefined,bob.cookie)).body[0].payload,encryptedPoll);
    assert.equal((await request('chats/'+direct.body.id+'/messages','GET',undefined,bob.cookie)).body[0].poll_id,cp.body.id);
    await db.query('DELETE FROM messages WHERE id=$1',[cp.body.id]);
    assert.equal((await request('polls/'+cp.body.id,'GET',undefined,bob.cookie)).status,404);

    const editableEnvelope=await encryptMessage(direct.body.id,{body:'До правки',attachments:[]},devices.slice(0,2));
    const editable=await request('chats/'+direct.body.id+'/messages','POST',{envelope:editableEnvelope,clientId:crypto.randomUUID()},alice.cookie);
    const changedEnvelope=await encryptMessage(direct.body.id,{body:'После правки',attachments:[]},devices.slice(0,2));
    assert.equal((await request('chats/'+direct.body.id+'/messages/'+editable.body.id,'PATCH',{envelope:changedEnvelope},bob.cookie)).status,404);
    assert.equal((await request('chats/'+direct.body.id+'/messages/'+editable.body.id,'PATCH',{envelope:changedEnvelope},alice.cookie)).status,200);
    const changed=(await request('chats/'+direct.body.id+'/messages','GET',undefined,bob.cookie)).body.find((m:any)=>m.id===editable.body.id);assert.ok(changed.edited_at);assert.equal((await decryptMessage<any>(direct.body.id,changed.envelope,identities[1])).body,'После правки');

    // Shared pins cannot expose messages to outsiders or accept cross-chat IDs.
    const pinsPath='chats/'+direct.body.id+'/pins';
    assert.equal((await request(pinsPath,'POST',{messageId:editable.body.id},outsider.cookie)).status,404);
    assert.equal((await request(pinsPath,'POST',{messageId:crypto.randomUUID()},alice.cookie)).status,404);
    assert.equal((await request(pinsPath,'POST',{messageId:editable.body.id},alice.cookie)).status,200);
    assert.equal((await request(pinsPath,'POST',{messageId:editable.body.id},bob.cookie)).body.length,1);
    const pinned=await request(pinsPath,'GET',undefined,bob.cookie);assert.equal(pinned.body[0].id,editable.body.id);assert.ok(pinned.body[0].envelope);
    assert.equal((await request(pinsPath,'GET',undefined,outsider.cookie)).status,404);
    assert.equal((await request(pinsPath+'/'+editable.body.id,'DELETE',undefined,outsider.cookie)).status,404);
    assert.equal((await request(pinsPath+'/'+editable.body.id,'DELETE',undefined,bob.cookie)).body.length,0);
    const replyContent={body:'Ответ',attachments:[],reply:{id:editable.body.id,name:'Автор',body:'После правки'}};
    const replyEnvelope=await encryptMessage(direct.body.id,replyContent,devices.slice(0,2));
    const replyResult=await request('chats/'+direct.body.id+'/messages','POST',{envelope:replyEnvelope,clientId:crypto.randomUUID()},alice.cookie);assert.equal(replyResult.status,201);
    const replied=(await request('chats/'+direct.body.id+'/messages','GET',undefined,bob.cookie)).body.find((m:any)=>m.id===replyResult.body.id);
    assert.deepEqual(await decryptMessage(direct.body.id,replied.envelope,identities[1]),replyContent);assert.ok(!JSON.stringify(replied.envelope).includes('После правки'));
    await db.query('DELETE FROM messages WHERE id=$1',[replyResult.body.id]);

    // Calls: encrypted signaling, access controls, busy state, timeout and teardown.
    // Idle synchronization omits bodies and avatars; edits invalidate the fingerprint.
    const snapshot=await request('chats/'+direct.body.id+'/messages?sync=1','GET',undefined,alice.cookie);
    assert.equal(snapshot.status,200,JSON.stringify(snapshot.body));assert.ok(Array.isArray(snapshot.body.data));
    const unchanged=await request('chats/'+direct.body.id+'/messages?sync=1&revision='+snapshot.body.revision,'GET',undefined,alice.cookie);
    assert.deepEqual(unchanged.body,{revision:snapshot.body.revision,unchanged:true});assert.ok(JSON.stringify(unchanged.body).length<100);
    assert.equal((await request('chats/'+direct.body.id+'/messages?sync=1&revision='+snapshot.body.revision,'GET',undefined,outsider.cookie)).status,404);
    assert.equal((await request('chats/'+direct.body.id+'/messages/'+editable.body.id,'PATCH',{envelope:changedEnvelope},alice.cookie)).status,200);
    const modified=await request('chats/'+direct.body.id+'/messages?sync=1&revision='+snapshot.body.revision,'GET',undefined,alice.cookie);
    assert.notEqual(modified.body.revision,snapshot.body.revision);assert.ok(Array.isArray(modified.body.data));
    const chatSnapshot=await request('chats?sync=1','GET',undefined,alice.cookie);
    assert.equal(chatSnapshot.status,200,JSON.stringify(chatSnapshot.body));assert.ok(Array.isArray(chatSnapshot.body.data));
    assert.equal((await request('chats?sync=1&revision='+chatSnapshot.body.revision,'GET',undefined,alice.cookie)).body.unchanged,true);
    await db.query('DELETE FROM messages WHERE id=$1',[editable.body.id]);

    const callId=crypto.randomUUID();
    const callOffer=await encryptMessage(callId,{callId,description:{type:'offer',sdp:'encrypted test offer'}},devices.slice(0,2));
    const callStart=await request('calls','POST',{id:callId,chatId:direct.body.id,deviceId:identities[0].id,offer:callOffer,video:true},alice.cookie);
    assert.equal(callStart.status,201,JSON.stringify(callStart.body));
    assert.equal((await request('calls','GET',undefined,bob.cookie)).body[0].video,true);
    assert.equal((await request('calls/'+callId,'GET',undefined,outsider.cookie)).status,404);
    const callDetails=await request('calls/'+callId,'GET',undefined,bob.cookie);
    assert.equal(callDetails.body.offer.ciphertext,callOffer.ciphertext);
    const callAnswer=await encryptMessage(callId,{callId,description:{type:'answer',sdp:'encrypted test answer'}},devices.slice(0,2));
    assert.equal((await request('calls/'+callId,'POST',{action:'accept',deviceId:identities[1].id,answer:callAnswer},bob.cookie)).status,200);
    const mediaPath='calls/'+callId+'/media';
    const frame=async(i:number)=>({deviceId:identities[i].id,seq:1,after:0,packet:await encryptMessage(callId,{sound:'test'},[devices[1-i]])});
    assert.equal((await request(mediaPath,'POST',await frame(0),outsider.cookie)).status,403);
    const packet=await frame(0);
    assert.equal((await request(mediaPath,'POST',packet,alice.cookie)).status,200);
    const receivedAudio=await request(mediaPath,'POST',await frame(1),bob.cookie);
    assert.deepEqual(receivedAudio.body[0].packet,packet.packet);
    assert.equal((await request('calls/'+callId,'POST',{action:'end',deviceId:identities[0].id},alice.cookie)).status,200);
    const endedCall=await request('calls/'+callId,'GET',undefined,bob.cookie);
    assert.equal(endedCall.body.state,'ended');assert.equal(endedCall.body.offer,null);assert.equal(endedCall.body.answer,null);
    for(const route of ['streams','streams/config']){
      assert.equal((await request(route,'GET',undefined,alice.cookie)).status,410);
      assert.equal((await request(route,'POST',{},alice.cookie)).status,410);
    }

    assert.equal(
      (
        await request(
          `chats/${direct.body.id}/messages`,
          "POST",
          { body: "raw text" },
          alice.cookie,
        )
      ).status,
      400,
    );
    const envelope = await encryptMessage(
      direct.body.id,
      { body: "Личное сообщение", attachments: [] },
      devices.slice(0, 2),
    );
    const clientId = crypto.randomUUID();
    assert.equal(
      (
        await request(
          `chats/${direct.body.id}/messages`,
          "POST",
          { envelope, clientId },
          alice.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      (
        await request(
          `chats/${direct.body.id}/messages`,
          "GET",
          undefined,
          bob.cookie,
        )
      ).body[0].body,
      "🔒 Зашифрованное сообщение",
    );
    assert.equal(
      (
        await request(
          `chats/${direct.body.id}/messages`,
          "GET",
          undefined,
          outsider.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          `chats/${direct.body.id}/messages`,
          "POST",
          { body: "Чужой" },
          outsider.cookie,
        )
      ).status,
      404,
    );
    const received = (
      await request(
        `chats/${direct.body.id}/messages`,
        "GET",
        undefined,
        bob.cookie,
      )
    ).body[0];
    assert.equal(
      (
        await decryptMessage<{ body: string }>(
          direct.body.id,
          received.envelope,
          identities[1],
        )
      ).body,
      "Личное сообщение",
    );
    await request(
      `chats/${direct.body.id}/messages`,
      "POST",
      { envelope, clientId },
      alice.cookie,
    );
    assert.equal(
      (
        await request(
          `chats/${direct.body.id}/messages`,
          "GET",
          undefined,
          bob.cookie,
        )
      ).body.length,
      1,
    );
    const notices = await Promise.all([
      request("notifications", "POST", {}, bob.cookie),
      request("notifications", "POST", {}, bob.cookie),
    ]);
    for (const notice of notices)
      assert.equal(
        notice.status,
        200,
        JSON.stringify(notice.body) + " " + output,
      );
    assert.equal(
      notices.reduce((n, r) => n + r.body.length, 0),
      1,
    );
    assert.deepEqual(
      (await request("notifications", "POST", {}, bob.cookie)).body,
      [],
    );
    const privateUpload = await request(
      "uploads",
      "POST",
      {
        name: "encrypted",
        mime: "application/octet-stream",
        size: 3,
        chatId: direct.body.id,
      },
      alice.cookie,
    );
    assert.equal(privateUpload.status, 201);
    const uid = privateUpload.body.id;
    assert.equal(
      (await request(`uploads/${uid}/0`, "POST", { data: "AQID" }, bob.cookie))
        .status,
      404,
    );
    assert.equal(
      (await request(`uploads/${uid}/complete`, "POST", {}, alice.cookie))
        .status,
      400,
    );
    assert.equal(
      (
        await request(
          `uploads/${uid}/0`,
          "POST",
          { data: "AQ==" },
          alice.cookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          `uploads/${uid}/0`,
          "POST",
          { data: "AQID" },
          alice.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (await request(`uploads/${uid}/complete`, "POST", {}, alice.cookie))
        .status,
      200,
    );
    assert.equal(
      (await request(`uploads/${uid}`, "GET", undefined, bob.cookie)).status,
      404,
    );
    assert.equal(
      (
        await request(
          `chats/${direct.body.id}/messages`,
          "POST",
          { envelope, clientId: crypto.randomUUID(), attachmentIds: [uid] },
          alice.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      (await request(`uploads/${uid}/0`, "GET", undefined, bob.cookie)).body
        .data,
      "AQID",
    );
    assert.equal(
      (await request(`uploads/${uid}`, "GET", undefined, outsider.cookie))
        .status,
      404,
    );
    assert.equal(
      (
        await request(
          "posts",
          "POST",
          { body: "", attachmentIds: [uid] },
          alice.cookie,
        )
      ).status,
      400,
    );
    const pub = await request(
      "uploads",
      "POST",
      { name: "photo.png", mime: "image/png", size: 3 },
      alice.cookie,
    );
    await request(
      `uploads/${pub.body.id}/0`,
      "POST",
      { data: "AQID" },
      alice.cookie,
    );
    await request(`uploads/${pub.body.id}/complete`, "POST", {}, alice.cookie);
    assert.equal(
      (
        await request(
          "posts",
          "POST",
          { body: "", attachmentIds: [pub.body.id] },
          bob.cookie,
        )
      ).status,
      400,
    );
    const photoPost = await request(
      "posts",
      "POST",
      { body: "", attachmentIds: [pub.body.id] },
      alice.cookie,
    );
    assert.equal(photoPost.status, 201);
    assert.equal(
      (await request(`uploads/${pub.body.id}/0`, "GET", undefined, bob.cookie))
        .status,
      200,
    );
    assert.equal(
      (
        await request(
          "uploads",
          "POST",
          { name: "page.html", mime: "text/html", size: 3 },
          alice.cookie,
        )
      ).status,
      400,
    );
    const group = await request(
      "chats",
      "POST",
      { userIds: [bob.id, vera.id], isGroup: true, title: "Компания" },
      alice.cookie,
    );
    assert.equal(group.status, 201);
    await request(
      `chats/${group.body.id}/messages`,
      "POST",
      {
        envelope: await encryptMessage(
          group.body.id,
          { body: "Всем привет", attachments: [] },
          devices.slice(0, 3),
        ),
        clientId: crypto.randomUUID(),
      },
      vera.cookie,
    );
    assert.equal(
      (
        await request(
          `chats/${group.body.id}/messages`,
          "GET",
          undefined,
          bob.cookie,
        )
      ).body.length,
      1,
    );
    assert.equal(
      (await request("chats", "GET", undefined, outsider.cookie)).body.length,
      0,
    );

    // Comment ownership and edited marker, with no effect on later fixture counts.
    const existingComment=(await request('posts/'+post.body.id+'/comments','GET',undefined,alice.cookie)).body[0];
    const commentOwner=accounts.find(a=>a.id===existingComment.author.id)!;
    const otherCommentUser=accounts.find(a=>a.id!==existingComment.author.id)!;
    assert.equal((await request('posts/'+post.body.id+'/comments/'+existingComment.id,'PATCH',{body:'Изменённый комментарий'},otherCommentUser.cookie)).status,404);
    assert.equal((await request('posts/'+post.body.id+'/comments/'+existingComment.id,'PATCH',{body:'Изменённый комментарий'},commentOwner.cookie)).status,200);
    assert.ok((await request('posts/'+post.body.id+'/comments','GET',undefined,alice.cookie)).body[0].edited_at);
    await request('posts/'+post.body.id+'/comments','POST',{body:'Удаляемый комментарий'},alice.cookie);
    const commentsNow=(await request('posts/'+post.body.id+'/comments','GET',undefined,alice.cookie)).body;
    const removable=commentsNow.find((c:any)=>c.body==='Удаляемый комментарий');
    assert.equal((await request('posts/'+post.body.id+'/comments/'+removable.id,'DELETE',undefined,bob.cookie)).status,404);
    assert.equal((await request('posts/'+post.body.id+'/comments/'+removable.id,'DELETE',undefined,alice.cookie)).status,200);

    // Economy grants are serialized, idempotent and based on Moscow dates.
    const visits = await Promise.all([
      request("rewards/visit", "POST", {}, alice.cookie),
      request("rewards/visit", "POST", {}, alice.cookie),
    ]);
    for (const v of visits)
      assert.equal(v.status, 200, JSON.stringify(v.body) + output);
    assert.equal(
      visits.reduce((n, v) => n + v.body.granted, 0),
      15,
    );
    assert.equal(
      (await request("rewards", "GET", undefined, alice.cookie)).body.balance,
      15,
    );
    assert.equal(
      (await request("rewards/claim", "POST", {}, outsider.cookie)).status,
      400,
    );
    await db.query(
      "UPDATE wallets SET last_visit=(now() AT TIME ZONE 'Europe/Moscow')::date-1 WHERE user_id=$1",
      [alice.id],
    );
    await db.query(
      "DELETE FROM baton_ledger WHERE user_id=$1 AND ref LIKE 'visit:%'",
      [alice.id],
    );
    assert.equal(
      (await request("rewards/visit", "POST", {}, alice.cookie)).body.granted,
      30,
    );
    await db.query(
      "UPDATE wallets SET last_visit=(now() AT TIME ZONE 'Europe/Moscow')::date-3 WHERE user_id=$1",
      [alice.id],
    );
    await db.query(
      "DELETE FROM baton_ledger WHERE user_id=$1 AND ref LIKE 'visit:%'",
      [alice.id],
    );
    assert.equal(
      (await request("rewards/visit", "POST", {}, alice.cookie)).body.granted,
      15,
    );
    await db.query(
      "UPDATE daily_quests SET kind='comments',target=1,progress=0,claimed=false WHERE user_id=$1",
      [alice.id],
    );
    assert.equal(
      (
        await request(
          "posts/" + post.body.id + "/comments",
          "POST",
          { body: "Квест" },
          alice.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      (await request("rewards", "GET", undefined, alice.cookie)).body.quest
        .progress,
      1,
    );
    await Promise.all([
      request("rewards/claim", "POST", {}, alice.cookie),
      request("rewards/claim", "POST", {}, alice.cookie),
    ]);
    assert.equal(
      (await request("rewards", "GET", undefined, alice.cookie)).body.balance,
      90,
    );
    assert.equal(
      (
        await request(
          "plus/buy",
          "POST",
          { requestId: crypto.randomUUID() },
          alice.cookie,
        )
      ).status,
      400,
    );
    await db.query("UPDATE wallets SET balance=1050 WHERE user_id=$1", [
      alice.id,
    ]);
    const purchase = crypto.randomUUID();
    for (let i = 0; i < 2; i++)
      assert.equal(
        (
          await request(
            "plus/buy",
            "POST",
            { requestId: purchase },
            alice.cookie,
          )
        ).status,
        200,
      );
    assert.equal(
      (await request("rewards", "GET", undefined, alice.cookie)).body.balance,
      50,
    );
    assert.equal(
      (await request("me", "GET", undefined, alice.cookie)).body.plus_active,
      true,
    );
    for (const emoji of ["😁", "😳", "🥺"])
      assert.equal(
        (
          await request(
            "posts/" + post.body.id + "/reactions",
            "POST",
            { emoji, active: true },
            alice.cookie,
          )
        ).status,
        200,
      );
    assert.equal(
      (
        await request(
          "posts/" + post.body.id + "/reactions",
          "POST",
          { emoji: "😎", active: true },
          alice.cookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          "posts/" + post.body.id + "/reactions",
          "POST",
          { emoji: "👍", active: true },
          bob.cookie,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await request(
          "messages/" + received.id + "/reactions",
          "POST",
          { emoji: "👍", active: true },
          alice.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "messages/" + received.id + "/reactions",
          "GET",
          undefined,
          outsider.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (await request("posts", "GET", undefined, alice.cookie)).body.find(
        (p: any) => p.id === post.body.id,
      ).reactions.length,
      3,
    );
    assert.equal(
      (
        await request(
          "users/" + bob.id + "/verification",
          "PATCH",
          { verified: true },
          alice.cookie,
        )
      ).status,
      403,
    );
    const ownerId = "5158ea3a-fcb5-44cb-8f29-362b94aa1744";
    await db.query(
      "INSERT INTO users(id,handle,name,name_key,color) VALUES($1,'владелец','Владелец','владелец','#ffffff')",
      [ownerId],
    );
    await db.query(
      "INSERT INTO telejka_auth.credentials(user_id,password_hash) VALUES($1,$2)",
      [ownerId, await bcrypt.hash("owner-password", 12)],
    );
    const ownerLogin = await request("auth/login", "POST", {
      name: "Владелец",
      password: "owner-password",
    });
    const ownerCookie = ownerLogin.cookie.split(";")[0];
    assert.equal(ownerLogin.body.can_manage_verification, true);
    assert.equal((await request('studio','POST',{config:{}},ownerCookie)).status,403);
    await db.query('UPDATE telejka_auth.studio_credentials SET password_hash=$1',[await bcrypt.hash('fixture-admin-password',12)]);
    assert.equal((await request('studio/unlock','POST',{password:'wrong'},ownerCookie)).status,403);
    assert.equal((await request('studio/unlock','POST',{password:'fixture-admin-password'},ownerCookie)).status,200);
    const config={overrides:[],blocks:[{id:'hello',type:'button',text:'Открыть',action:{type:'navigate',url:'/feed'}}],pages:[]};
    assert.equal((await request('studio','POST',{revision:0,config},ownerCookie)).status,200);
    assert.equal((await request('studio','POST',{revision:0,config},ownerCookie)).status,409);
    assert.deepEqual((await request('studio','GET',undefined,alice.cookie)).body.config,config);
    assert.equal((await request('studio','POST',{revision:1,config:{...config,blocks:[{...config.blocks[0],action:{type:'navigate',url:'javascript:alert(1)'}}]}},ownerCookie)).status,400);
    assert.equal((await request('studio/history','GET',undefined,ownerCookie)).body.length,1);
    assert.equal((await request('studio/history','GET',undefined,alice.cookie)).status,403);

    assert.equal(
      (await request("rewards", "GET", undefined, ownerCookie)).body.unlimited,
      true,
    );
    assert.equal(
      (await request("rewards", "GET", undefined, alice.cookie)).body.unlimited,
      false,
    );
    const ownerPurchase = crypto.randomUUID();
    for (let i = 0; i < 2; i++)
      assert.equal(
        (
          await request(
            "plus/buy",
            "POST",
            { requestId: ownerPurchase },
            ownerCookie,
          )
        ).status,
        200,
      );
    assert.equal(
      (await request("rewards", "GET", undefined, ownerCookie)).body.balance,
      0,
    );
    assert.equal(
      (await request("rewards", "GET", undefined, ownerCookie)).body
        .plus_active,
      true,
    );
    assert.equal(
      (
        await request(
          "plus/buy",
          "POST",
          { requestId: crypto.randomUUID(), unlimited: true },
          bob.cookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          "plus/buy",
          "POST",
          { requestId: crypto.randomUUID() },
          bob.cookie,
        )
      ).status,
      400,
    );

    for (const verified of [true, false]) {
      assert.equal(
        (
          await request(
            "users/" + bob.id + "/verification",
            "PATCH",
            { verified },
            ownerCookie,
          )
        ).status,
        200,
      );
      assert.equal(
        (await request("users/" + bob.id, "GET", undefined, alice.cookie)).body
          .verified,
        verified,
      );
    }
    assert.equal(
      (
        await request(
          "uploads",
          "POST",
          { name: "song.mp3", mime: "audio/mpeg", size: 3 },
          bob.cookie,
        )
      ).status,
      403,
    );
    const song = await request(
      "uploads",
      "POST",
      { name: "song.mp3", mime: "audio/mpeg", size: 3 },
      alice.cookie,
    );
    assert.equal(song.status, 201);
    assert.equal(
      (
        await request(
          "me/music",
          "POST",
          { uploadId: song.body.id },
          alice.cookie,
        )
      ).status,
      400,
    );
    await request(
      "uploads/" + song.body.id + "/0",
      "POST",
      { data: "AQID" },
      alice.cookie,
    );
    await request(
      "uploads/" + song.body.id + "/complete",
      "POST",
      {},
      alice.cookie,
    );
    assert.equal(
      (
        await request(
          "me/music",
          "POST",
          { uploadId: song.body.id },
          ownerCookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          "me/music",
          "POST",
          { uploadId: song.body.id },
          alice.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "users/" + alice.id + "/music",
          "GET",
          undefined,
          bob.cookie,
        )
      ).body.name,
      "song.mp3",
    );
    assert.equal(
      (
        await request(
          "uploads/" + song.body.id + "/0",
          "GET",
          undefined,
          bob.cookie,
        )
      ).status,
      200,
    );
    const prefs = {
      is_private: true,
      name_color: "#ff0000",
      allowed_ids: [bob.id],
    };
    assert.equal(
      (await request("me/preferences", "PATCH", prefs, alice.cookie)).status,
      200,
    );
    assert.equal(
      (await request("me/preferences", "PATCH", prefs, vera.cookie)).status,
      403,
    );
    assert.equal(
      (
        await request(
          "users/" + alice.id + "/music",
          "GET",
          undefined,
          outsider.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          "uploads/" + song.body.id + "/0",
          "GET",
          undefined,
          outsider.cookie,
        )
      ).status,
      404,
    );
    const locked = await request(
      "users/" + alice.id,
      "GET",
      undefined,
      outsider.cookie,
    );
    const lookup=(cookie:string)=>request("ai-feed","POST",{author:"Алиса"},cookie)
    assert.equal((await lookup(outsider.cookie)).body.profiles.length,0)
    assert.equal((await lookup(bob.cookie)).body.profiles[0].name,"Алиса")
    const digest=await request("ai-feed","POST",{days:7},outsider.cookie)
    assert.equal(digest.status,200)
    assert.ok(!digest.body.posts.some((p:any)=>p.name==="Алиса"))
    const privatePost=await db.query<{id:string}>("INSERT INTO posts(user_id,body) VALUES($1,'private-test') RETURNING id",[alice.id])
    const publicPost=await db.query<{id:string}>("INSERT INTO posts(user_id,body) VALUES($1,'public-test') RETURNING id",[bob.id])
    for(const [postId,writer] of [[privatePost.rows[0].id,bob.id],[publicPost.rows[0].id,alice.id]]){
      await db.query("INSERT INTO comments(post_id,user_id,body) VALUES($1,$2,'private reply')",[postId,writer])
      assert.deepEqual(await replies(outsider.cookie,{postId}),[])
      assert.equal((await replies(bob.cookie,{postId}))[0].body,'private reply')
      await db.query("DELETE FROM posts WHERE id=$1",[postId])
    }
    assert.equal(locked.body.can_view, false);
    assert.equal(locked.body.bio, "");
    assert.equal(locked.body.post_count, 0);
    assert.equal(
      (
        await request(
          "posts?author=" + alice.id,
          "GET",
          undefined,
          outsider.cookie,
        )
      ).body.length,
      0,
    );
    assert.equal(
      (await request("hashtags", "GET", undefined, outsider.cookie)).body
        .length,
      0,
    );
    assert.equal(
      (
        await request(
          "posts/" + post.body.id + "/comments",
          "GET",
          undefined,
          outsider.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          "posts/" + post.body.id + "/like",
          "POST",
          { liked: true },
          outsider.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          "uploads/" + pub.body.id + "/0",
          "GET",
          undefined,
          outsider.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          "uploads/" + pub.body.id + "/0",
          "GET",
          undefined,
          bob.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "chats",
          "POST",
          { userIds: [alice.id], isGroup: false },
          outsider.cookie,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await request(
          "chats",
          "POST",
          { userIds: [alice.id], isGroup: true, title: "Обход" },
          outsider.cookie,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await request(
          "users/" + bob.id + "/block",
          "POST",
          { blocked: true },
          alice.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "chats/" + direct.body.id + "/messages",
          "POST",
          { envelope, clientId: crypto.randomUUID() },
          bob.cookie,
        )
      ).status,
      403,
    );
    assert.equal(
      (await request("posts?author=" + alice.id, "GET", undefined, bob.cookie))
        .body.length,
      0,
    );
    await request(
      "users/" + bob.id + "/block",
      "POST",
      { blocked: false },
      alice.cookie,
    );
    assert.ok(
      (await request("posts?author=" + alice.id, "GET", undefined, bob.cookie))
        .body.length > 0,
    );
    await db.query(
      "UPDATE users SET plus_until=now()-interval '1 day' WHERE id=$1",
      [alice.id],
    );
    assert.equal(
      (await request("users/" + alice.id, "GET", undefined, outsider.cookie))
        .body.can_view,
      false,
      "Expired PLUS must not expose private posts",
    );
    assert.equal(
      (
        await request(
          "me/preferences",
          "PATCH",
          { is_private: false, name_color: null, allowed_ids: [] },
          alice.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "chats/" + direct.body.id,
          "DELETE",
          undefined,
          alice.cookie,
        )
      ).body.result,
      "hidden",
    );
    assert.equal(
      (await request("chats", "GET", undefined, alice.cookie)).body.some(
        (c: any) => c.id === direct.body.id,
      ),
      false,
    );
    assert.ok(
      (
        await request(
          "chats/" + direct.body.id + "/messages",
          "GET",
          undefined,
          alice.cookie,
        )
      ).body.length > 0,
      "Removing a contact preserves message history",
    );
    assert.ok(
      (
        await request(
          "chats/" + direct.body.id + "/messages",
          "GET",
          undefined,
          bob.cookie,
        )
      ).body.length > 0,
    );
    assert.equal(
      (
        await request(
          "chats/" + direct.body.id + "/messages",
          "POST",
          { envelope, clientId: crypto.randomUUID() },
          bob.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      (await request("chats", "GET", undefined, alice.cookie)).body.some(
        (c: any) => c.id === direct.body.id,
      ),
      true,
    );
    assert.equal(
      (
        await request(
          "chats/" + group.body.id,
          "DELETE",
          undefined,
          outsider.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (await request("chats/" + group.body.id, "DELETE", undefined, bob.cookie))
        .body.result,
      "left",
    );
    assert.equal(
      (
        await request(
          "chats/" + group.body.id + "/messages",
          "GET",
          undefined,
          bob.cookie,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          "chats/" + group.body.id,
          "DELETE",
          undefined,
          alice.cookie,
        )
      ).body.result,
      "deleted",
    );
    assert.equal(
      (
        await request(
          "chats/" + group.body.id + "/messages",
          "GET",
          undefined,
          vera.cookie,
        )
      ).status,
      404,
    );

    assert.equal(
      (
        await request(
          "users/" + alice.id + "/music",
          "GET",
          undefined,
          bob.cookie,
        )
      ).body.name,
      "song.mp3",
    );
    assert.equal(
      (await request("me/music", "DELETE", undefined, alice.cookie)).status,
      200,
    );
    assert.equal(
      (await request("uploads/" + song.body.id, "GET", undefined, alice.cookie))
        .status,
      404,
    );
    const forged = await fetch(`${origin}/api/posts`, {
      method: "POST",
      headers: { Origin: "https://evil.example", Cookie: alice.cookie },
      body: JSON.stringify({ body: "Forged" }),
    });
    assert.equal(forged.status, 403);
    const updated = await request(
      "me",
      "PATCH",
      { name: "Алиса Новая", bio: "Новое описание", avatar: null },
      alice.cookie,
    );
    assert.equal(updated.status, 200);
    await db.query(
      "INSERT INTO rate_limits(key,count,resets_at) VALUES ($1,120,now()+interval '1 minute') ON CONFLICT(key) DO UPDATE SET count=120,resets_at=now()+interval '1 minute'",
      ["write:" + outsider.id],
    );
    assert.equal(
      (
        await request(
          "posts",
          "POST",
          { body: "rate limited" },
          outsider.cookie,
        )
      ).status,
      429,
    );
    assert.equal(
      (
        await request("auth/login", "POST", {
          name: "Алиса Новая",
          password: "test-password-123",
        })
      ).status,
      200,
    );
    assert.equal((await request('push/key','GET')).status,401);
    const pushKey = await request('push/key','GET',undefined,alice.cookie);
    assert.equal(pushKey.status,200);
    assert.deepEqual(Object.keys(pushKey.body),['publicKey']);
    assert.equal(pushKey.body.publicKey.length,87);
    assert.deepEqual((await request('push/key','GET',undefined,alice.cookie)).body,pushKey.body);
    assert.equal((await request('push/status','GET',undefined,alice.cookie)).body.connected,false);
    assert.equal((await request('push/test','POST',{},alice.cookie)).status,409);
    const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/test-only',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}};
    assert.equal((await request('push/subscription','POST',{...subscription,endpoint:'https://127.0.0.1/private'},alice.cookie)).status,400);
    assert.equal((await request('push/subscription','POST',subscription,alice.cookie)).status,200);
    assert.equal((await request('push/subscription','POST',subscription,alice.cookie)).status,200);
    assert.equal((await request('push/status','GET',undefined,alice.cookie)).body.connected,true);
    assert.equal((await db.query('SELECT * FROM push_subscriptions')).rows.length,1);
    await request('push/subscription','DELETE',undefined,bob.cookie);
    assert.equal((await db.query('SELECT * FROM push_subscriptions')).rows.length,1);
    // Real transactions: doubling, exact large balances, spin replay, inventory and competing buyers.
    await db.query('DELETE FROM rate_limits');
    await db.query("UPDATE wallets SET balance=45,streak=2,last_visit=(now() AT TIME ZONE 'Europe/Moscow')::date-1 WHERE user_id=$1",[alice.id]);
    await db.query("DELETE FROM baton_ledger WHERE user_id=$1 AND ref LIKE 'visit:%'",[alice.id]);
    const third=await request('rewards/visit','POST',{},alice.cookie);assert.equal(third.body.granted,60);assert.equal(third.body.balance,105);
    await db.query("UPDATE wallets SET streak=60,last_visit=(now() AT TIME ZONE 'Europe/Moscow')::date-1 WHERE user_id=$1",[alice.id]);
    await db.query("DELETE FROM baton_ledger WHERE user_id=$1 AND ref LIKE 'visit:%'",[alice.id]);
    const large=await request('rewards/visit','POST',{},alice.cookie);assert.equal(BigInt(large.body.granted),15n*(2n**60n));
    await db.query('UPDATE wallets SET balance=2000 WHERE user_id=$1',[alice.id]);
    const spinId=crypto.randomUUID();
    for(const stake of [9,1001,10.5])assert.equal((await request('rewards/spin','POST',{stake,requestId:crypto.randomUUID()},alice.cookie)).status,400);
    const spins=await Promise.all([request('rewards/spin','POST',{stake:100,requestId:spinId},alice.cookie),request('rewards/spin','POST',{stake:100,requestId:spinId},alice.cookie)]);
    assert.equal(spins[0].status,200,JSON.stringify(spins[0].body));assert.deepEqual(spins[0].body,spins[1].body);
    assert.equal((await db.query('SELECT * FROM reward_spins WHERE user_id=$1',[alice.id])).rows.length,1);
    const bonus=spins[0].body.prize==='baton10'?10:spins[0].body.prize==='baton30'?30:0;
    assert.equal(Number((await request('economy','GET',undefined,alice.cookie)).body.balance),1900+bonus);
    const medal=(await db.query<{id:string}>("INSERT INTO reward_items(owner_id,kind) VALUES($1,'gold') RETURNING id",[alice.id])).rows[0];
    assert.ok((await request('me','GET',undefined,alice.cookie)).body.medals.includes('gold'));
    const listingData={itemId:medal.id,price:150,requestId:crypto.randomUUID()};
    assert.equal((await request('market/list','POST',listingData,bob.cookie)).status,404);
    const listing=await request('market/list','POST',listingData,alice.cookie);assert.equal(listing.status,200,JSON.stringify(listing.body));
    assert.equal((await request('market/list','POST',listingData,alice.cookie)).body.id,listing.body.id);
    assert.equal((await request('market/'+listing.body.id+'/buy','POST',{},alice.cookie)).status,400);
    for(const a of [bob,vera])await db.query('INSERT INTO wallets(user_id,balance) VALUES($1,1000) ON CONFLICT(user_id) DO UPDATE SET balance=1000',[a.id]);
    const buyers=await Promise.all([request('market/'+listing.body.id+'/buy','POST',{},bob.cookie),request('market/'+listing.body.id+'/buy','POST',{},vera.cookie)]);
    assert.deepEqual(buyers.map(b=>b.status).sort(),[200,409]);
    const winner=buyers[0].status===200?bob:vera;
    assert.equal((await request('market/'+listing.body.id+'/buy','POST',{},winner.cookie)).status,200);
    assert.equal(Number((await request('economy','GET',undefined,winner.cookie)).body.balance),850);
    assert.ok((await request('me','GET',undefined,winner.cookie)).body.medals.includes('gold'));
    assert.ok(!(await request('me','GET',undefined,alice.cookie)).body.medals.includes('gold'));
    const voucher=(await db.query<{id:string}>("INSERT INTO reward_items(owner_id,kind) VALUES($1,'forever') RETURNING id",[alice.id])).rows[0];
    const voucherListing=await request('market/list','POST',{itemId:voucher.id,price:200,requestId:crypto.randomUUID()},alice.cookie);
    assert.equal((await request('inventory/'+voucher.id+'/activate','POST',{},alice.cookie)).status,409);
    assert.equal((await request('market/'+voucherListing.body.id+'/cancel','POST',{},bob.cookie)).status,403);
    assert.equal((await request('market/'+voucherListing.body.id+'/cancel','POST',{},alice.cookie)).status,200);
    assert.equal((await request('inventory/'+voucher.id+'/activate','POST',{},alice.cookie)).status,200);
    assert.match((await request('me','GET',undefined,alice.cookie)).body.plus_until,/^9999/);
    assert.equal((await request('inventory/'+voucher.id+'/activate','POST',{},alice.cookie)).status,200);
    const exportData={activeSubscription:true,price:300,requestId:crypto.randomUUID()};
    const exported=await request('market/list','POST',exportData,alice.cookie);assert.equal(exported.status,200,JSON.stringify(exported.body));
    assert.equal((await request('me','GET',undefined,alice.cookie)).body.plus_active,false);
    assert.equal((await request('market/list','POST',exportData,alice.cookie)).body.id,exported.body.id);

    // Plans are enforced by the server; mini cannot acquire PLUS privileges.
    await db.query('UPDATE users SET plus_until=NULL,mini_until=NULL WHERE id=$1',[bob.id]);
    await db.query('UPDATE wallets SET balance=300 WHERE user_id=$1',[bob.id]);
    assert.equal((await request('uploads','POST',{name:'encrypted',mime:'application/octet-stream',size:10,voice:true},bob.cookie)).status,403);
    const miniPurchase=crypto.randomUUID();
    for(let i=0;i<2;i++)assert.equal((await request('mini/buy','POST',{requestId:miniPurchase},bob.cookie)).status,200);
    const miniWallet=(await request('rewards','GET',undefined,bob.cookie)).body;
    assert.equal((await request('uploads','POST',{name:'encrypted',mime:'application/octet-stream',size:10,voice:true,chatId:direct.body.id},bob.cookie)).status,201);
    assert.equal(miniWallet.balance,150);assert.equal(miniWallet.mini_active,true);assert.equal(miniWallet.plus_active,false);
    assert.equal((await request('me/preferences','PATCH',{is_private:true,name_color:null,allowed_ids:[]},bob.cookie)).status,200);
    assert.equal((await request('me/preferences','PATCH',{is_private:true,name_color:'#ff0000',allowed_ids:[]},bob.cookie)).status,403);
    assert.equal((await request('channels','POST',{title:'mini cannot create'},bob.cookie)).status,403);
    await db.query("UPDATE users SET plus_until=now()+interval '1 month' WHERE id=$1",[alice.id]);
    const channel=await request('channels','POST',{title:'Тестовый канал',description:'Новости'},alice.cookie);assert.equal(channel.status,200,JSON.stringify(channel.body));
    const channelPath='channels/'+channel.body.id;
    assert.equal((await request(channelPath+'/subscription','POST',{subscribed:true},bob.cookie)).status,200);
    assert.equal((await request(channelPath+'/posts','POST',{body:'Чужая публикация',requestId:crypto.randomUUID()},bob.cookie)).status,403);
    const channelDraft={body:'Первая публикация',requestId:crypto.randomUUID()};
    const channelPost=await request(channelPath+'/posts','POST',channelDraft,alice.cookie);assert.equal(channelPost.status,200,JSON.stringify(channelPost.body));
    assert.equal((await request(channelPath+'/posts','POST',channelDraft,alice.cookie)).body.id,channelPost.body.id);
    assert.equal((await request(channelPath+'/posts','GET',undefined,bob.cookie)).body.length,1);
    assert.equal((await request(channelPath+'/posts/'+channelPost.body.id+'/comments','POST',{body:'Комментарий'},bob.cookie)).status,200);
    assert.equal((await request(channelPath+'/posts/'+channelPost.body.id+'/comments','GET',undefined,alice.cookie)).body.length,1);
    const channelNotices=(await request('notifications','POST',{},bob.cookie)).body;assert.ok(channelNotices.some((n:any)=>n.channel_id===channel.body.id));
    assert.ok(!(await request('notifications','POST',{},bob.cookie)).body.some((n:any)=>n.channel_id===channel.body.id));
    assert.equal((await request(channelPath+'/subscription','POST',{subscribed:true,notifications:false},bob.cookie)).status,200);
    await request(channelPath+'/posts','POST',{body:'Тихая публикация',requestId:crypto.randomUUID()},alice.cookie);
    assert.ok(!(await request('notifications','POST',{},bob.cookie)).body.some((n:any)=>n.channel_id===channel.body.id));
    assert.equal((await request(channelPath,'PATCH',{title:'Чужая правка',description:'',avatar:null},bob.cookie)).status,403);
    assert.equal((await request(channelPath,'PATCH',{title:'Новое имя канала',description:'Описание',avatar:null},alice.cookie)).status,200);
    assert.equal((await request(channelPath,'GET',undefined,bob.cookie)).body.title,'Новое имя канала');
    const [miniVoucher]= (await db.query<{id:string}>("INSERT INTO reward_items(owner_id,kind,tier) VALUES($1,'week','mini') RETURNING id",[bob.id])).rows;
    await db.query('UPDATE users SET mini_until=NULL,plus_until=NULL WHERE id=$1',[bob.id]);
    assert.equal((await request('inventory/'+miniVoucher.id+'/activate','POST',{},bob.cookie)).status,200);
    const miniProfile=(await request('me','GET',undefined,bob.cookie)).body;assert.equal(miniProfile.mini_active,true);assert.equal(miniProfile.plus_active,false);
    await db.query('INSERT INTO telejka_auth.owner_account(singleton,user_id) VALUES(true,$1)',[alice.id]);
    assert.equal((await request('me','GET',undefined,alice.cookie)).body.can_manage_verification,true);
    assert.equal((await request('rewards','GET',undefined,alice.cookie)).body.unlimited,true);
    assert.equal((await request('me','GET',undefined,bob.cookie)).body.can_manage_verification,false);
    assert.equal((await request(channelPath,'DELETE',undefined,bob.cookie)).status,403);
    assert.equal((await request(channelPath,'DELETE',undefined,alice.cookie)).status,200);

    await db.query("UPDATE users SET name='Александр Пугин 2',verified=true WHERE id=$1 RETURNING id",[bob.id]);
    assert.equal((await request('verification-recipient','GET',undefined,alice.cookie)).status,409);
    await db.query('INSERT INTO telejka_auth.site_admins(user_id) VALUES($1)',[bob.id]);
    assert.equal((await request('verification-recipient','GET',undefined,alice.cookie)).body.id,bob.id);
    assert.equal((await request('verification-recipient','GET',undefined,bob.cookie)).status,409);
    assert.equal((await request('me','GET',undefined,bob.cookie)).body.can_manage_verification,true);
    assert.equal((await request('rewards','GET',undefined,bob.cookie)).body.unlimited,false);
    assert.equal((await request('me','GET',undefined,alice.cookie)).body.can_manage_verification,true);
    assert.equal((await request('me','GET',undefined,outsider.cookie)).body.can_manage_verification,false);
    // Shared GIFs survive deletion of the post that uses them; PLUS is enforced server-side.
    const gifBytes=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
    const videoUpload=await request('uploads','POST',{name:'Test.mp4',mime:'video/mp4',size:1,chatId:null},alice.cookie);
    const vid=videoUpload.body.id;await request('uploads/'+vid+'/0','POST',{data:'YQ=='},alice.cookie);await request('uploads/'+vid+'/complete','POST',{},alice.cookie);
    const vd={category:'Обучение',segments:[{start:0,end:1,text:'Тест речи'}],summary:'Краткий тест',language:'ru'};
    assert.equal((await request('uploads/'+vid+'/video-details','POST',vd,bob.cookie)).status,404);
    assert.equal((await request('uploads/'+vid+'/video-details','POST',vd,alice.cookie)).status,200);
    assert.deepEqual((await request('uploads/'+vid,'GET',undefined,alice.cookie)).body.videoData,vd);
    assert.equal((await request('uploads/'+vid,'GET',undefined,bob.cookie)).status,404);
    const vp=await request('posts','POST',{body:'Видео тест',attachmentIds:[vid]},alice.cookie);assert.equal(vp.status,201,JSON.stringify(vp.body));

    const dubUpload=await request('uploads','POST',{name:'English.mp3',mime:'audio/mpeg',size:1,music:true},alice.cookie);assert.equal(dubUpload.status,201);
    const dubId=dubUpload.body.id;await request('uploads/'+dubId+'/0','POST',{data:'YQ=='},alice.cookie);await request('uploads/'+dubId+'/complete','POST',{},alice.cookie);
    const multilingual={...vd,subtitleTracks:[{language:'en',label:'English',segments:[{start:0,end:1,text:'Hello'}]}],audioTracks:[{language:'en',label:'English',uploadId:dubId}]};
    assert.equal((await request('uploads/'+vid+'/video-details','POST',multilingual,alice.cookie)).status,200);
    assert.deepEqual((await request('uploads/'+vid,'GET',undefined,alice.cookie)).body.videoData,multilingual);
    assert.equal((await request('uploads/'+dubId,'GET',undefined,outsider.cookie)).status,200);
    assert.equal((await request('uploads/'+vid+'/video-details','POST',{...multilingual,audioTracks:[{language:'en',label:'English',uploadId:musicFiles[0]}]},alice.cookie)).status,400);
    const byCategory=await request('posts?videos=true&category='+encodeURIComponent('Обучение'),'GET',undefined,alice.cookie);assert.ok(byCategory.body.some((p:any)=>p.attachments.some((a:any)=>a.id===vid)));
    const site={title:'Test',divider:'#889988',panel:'#101010',playerBg:'#362244',icons:'#ffffff',progress:'#ffaa00',bg:'#ffffff',ink:'#111111',accent:'#334455',blocks:[{kind:'title',text:'Hi',url:'',align:'left'}]};
    const saveSite=(cookie:string,action:string,create=false)=>request('sites/test-site','POST',{doc:site,action,create},cookie);
    assert.equal((await saveSite(alice.cookie,'save',true)).status,200);
    assert.equal((await request('sites/public/test-site')).status,404);
    assert.equal((await saveSite(bob.cookie,'publish')).status,409);
    const clip={kind:'video',width:65,mediaId:vid,text:'Clip',url:'',align:'left'};
    const sound={...clip,kind:'audio',mediaId:dubId};site.blocks.push(clip,sound);
    assert.equal((await request('sites/public/video/'+vid)).status,404);
    assert.equal((await saveSite(alice.cookie,'publish')).status,200);
    assert.deepEqual((await request('sites/public/test-site')).body,site);
    for(const file of [clip,sound]){
      const res=await fetch(origin+'/api/sites/public/'+file.kind+'/'+file.mediaId,{headers:{Range:'bytes=0-0'}});
      assert.equal(res.status,206);
      assert.equal((await res.arrayBuffer()).byteLength,1);
    }
    assert.equal((await saveSite(alice.cookie,'hide')).status,200);
    assert.equal((await request('sites/public/audio/'+dubId)).status,404);
    assert.equal((await request('sites/public/test-site')).status,404);
    const largeVideo = await request('uploads','POST',{name:'Large.mp4',mime:'video/mp4',size:120*1024*1024},outsider.cookie);
    assert.equal(largeVideo.status,201,JSON.stringify(largeVideo.body));
    assert.equal(largeVideo.body.chunks,480);
    const big=await request('uploads','POST',{name:'Test.mp4',mime:'video/mp4',size:26*1024*1024},outsider.cookie);
    const block=Buffer.alloc(262144,1).toString('base64');
    for(let i=0;i<104;i++) assert.ok((await request('uploads/'+big.body.id+'/'+i,'POST',{data:block},outsider.cookie)).status<300);
    assert.equal((await request('uploads/'+big.body.id+'/complete','POST',{},outsider.cookie)).status,200);
    assert.equal((await request('posts','POST',{body:'Big video',attachmentIds:[big.body.id]},outsider.cookie)).status,201);
    assert.equal((await request('uploads','POST',{name:'Large.jpg',mime:'image/jpeg',size:30*1024*1024},outsider.cookie)).status,400);
    const gifUpload=await request('uploads','POST',{name:'Тест.gif',mime:'image/gif',size:gifBytes.length,chatId:null},alice.cookie);
    assert.equal(gifUpload.status,201);
    const gifId=gifUpload.body.id;
    await request('uploads/'+gifId+'/0','POST',{data:gifBytes.toString('base64')},alice.cookie);
    await request('uploads/'+gifId+'/complete','POST',{},alice.cookie);
    const imageDoc={...site,blocks:[{kind:'image',imageId:gifId,url:'',text:'GIF',align:'center'}]};
    const imagePath=origin+'/api/sites/public/image/'+gifId;
    assert.equal((await request('sites/pictures','POST',{doc:imageDoc,action:'publish',create:true},bob.cookie)).status,400);
    assert.equal((await request('sites/pictures','POST',{doc:imageDoc,action:'save',create:true},alice.cookie)).status,200);
    assert.equal((await fetch(imagePath)).status,404);
    assert.equal((await request('sites/pictures','POST',{doc:imageDoc,action:'publish',create:false},alice.cookie)).status,200);
    const picture=await fetch(imagePath);assert.equal(picture.headers.get('content-type'),'image/gif');
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()),gifBytes);
    await request('sites/pictures','POST',{doc:imageDoc,action:'hide',create:false},alice.cookie);
    assert.equal((await fetch(imagePath)).status,404);
    assert.equal((await request('gifs','POST',{uploadId:gifId,title:'Коллекция тест'},bob.cookie)).status,400);
    assert.equal((await request('gifs','POST',{uploadId:gifId,title:'Коллекция тест'},alice.cookie)).status,200);
    assert.ok((await request('gifs?q='+encodeURIComponent('Коллекция'),'GET',undefined,bob.cookie)).body.some((g:any)=>g.id===gifId));
    assert.equal((await request('uploads/'+gifId+'/0','GET',undefined,bob.cookie)).status,200);
    const gifPost=await request('posts','POST',{body:'GIF collection test'},alice.cookie);
    const oldPlus=(await db.query<{plus_until:string|null}>('SELECT plus_until FROM users WHERE id=$1',[alice.id])).rows[0].plus_until;
    await db.query('UPDATE users SET plus_until=NULL WHERE id=$1',[alice.id]);
    assert.equal((await request('posts/'+gifPost.body.id+'/comments','POST',{gif:gifId},alice.cookie)).status,403);
    await db.query("UPDATE users SET plus_until=now()+interval '1 day' WHERE id=$1",[alice.id]);
    assert.equal((await request('posts/'+gifPost.body.id+'/comments','POST',{gif:gifId},alice.cookie)).status,201);
    assert.equal((await request('posts/'+gifPost.body.id+'/comments','GET',undefined,alice.cookie)).body[0].attachments[0].id,gifId);
    await request('posts/'+gifPost.body.id,'DELETE',undefined,alice.cookie);
    assert.equal((await request('uploads/'+gifId+'/0','GET',undefined,bob.cookie)).status,200);
    await db.query('UPDATE users SET plus_until=$1 WHERE id=$2',[oldPlus,alice.id]);
    await db.query('DELETE FROM uploads WHERE id=$1',[gifId]);
    const albumIds:string[]=[];
    for(let i=0;i<2;i++){const f=await request('uploads','POST',{name:'Кадр '+i,mime:'image/gif',size:gifBytes.length,chatId:null},alice.cookie);albumIds.push(f.body.id);await request('uploads/'+f.body.id+'/0','POST',{data:gifBytes.toString('base64')},alice.cookie);await request('uploads/'+f.body.id+'/complete','POST',{},alice.cookie)}
    const ordered=albumIds.reverse();const album=await request('posts','POST',{body:'Альбом',attachmentIds:ordered},alice.cookie);assert.equal(album.status,201);
    const savedAlbum=await request('posts/'+album.body.id,'GET',undefined,alice.cookie);assert.deepEqual(savedAlbum.body.attachments.map((a:any)=>a.id),ordered);
    await request('posts/'+album.body.id,'DELETE',undefined,alice.cookie);

    await videoDiscountsFlow({db,request,alice,bob});
    await commerceFlow({db,request,alice,bob,vera,direct,changedEnvelope,origin});
    await request("auth/logout", "POST", {}, alice.cookie);
    assert.equal((await db.query('SELECT * FROM push_subscriptions')).rows.length,0);
    assert.equal(
      (await request("me", "GET", undefined, alice.cookie)).status,
      401,
    );
    const login = await request("auth/login", "POST", {
      name: "Алиса Новая",
      password: "test-password-123",
    });
    assert.equal(login.status, 200);
    const freshCookie = login.cookie.split(";")[0];
    assert.equal(
      (await request(`posts/${post.body.id}`, "DELETE", undefined, freshCookie))
        .status,
      200,
    );
    assert.deepEqual(
      (await request("hashtags", "GET", undefined, freshCookie)).body,
      [],
    );
    assert.equal(
      (
        await db.query<{ count: number }>(
          "SELECT count(*)::int as count FROM comments",
        )
      ).rows[0].count,
      0,
    );
  },
);

