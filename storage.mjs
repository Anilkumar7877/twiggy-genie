import { put, get, head } from "@vercel/blob";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const random = () => randomBytes(32).toString("hex");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const derive = promisify(scrypt);
const remote = !!process.env.VERCEL;
if (!remote) mkdirSync(".local", { recursive: true });
const isPreconditionError = (e) =>
  e?.name === "BlobPreconditionFailedError" ||
  /precondition failed|etag mismatch|concurrent edit/i.test(e?.message || "");
async function read(key) {
  if (remote) {
    const result = await get(key, {
      access: "private",
      useCache: false,
      headers: { "cache-control": "no-cache" },
    });
    if (!result) return;
    return {
      data: await new Response(result.stream).json(),
      etag: result.blob.etag,
    };
  }
  try {
    const raw = readFileSync(".local/" + key, "utf8");
    return { data: JSON.parse(raw), etag: hash(raw) };
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
async function save(key, u, etag) {
  const raw = JSON.stringify(u);
  if (remote)
    return put(key, raw, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ifMatch: etag,
    });
  const path = ".local/" + key;
  if (!etag) return writeFileSync(path, raw, { flag: "wx" });
  if (hash(readFileSync(path)) !== etag) throw Error("Concurrent edit");
  writeFileSync(path + ".tmp", raw);
  renameSync(path + ".tmp", path);
}
export async function account(p, login) {
  const id = login ? hash(login.email.toLowerCase()) : random();
  let u = { profile: p, lines: {}, orders: [] },
    etag;
  if (login) {
    if (!p) {
      const old = await read(id);
      if (!old) throw Error("Invalid login");
      u = old.data;
      etag = old.etag;
    } else u.salt = random();
    const key = await derive(login.password, u.salt, 64);
    if (!p && !timingSafeEqual(key, Buffer.from(u.key, "hex")))
      throw Error("Invalid login");
    u.key = key.toString("hex");
  }
  const token = id + "." + random();
  u.session = hash(token);
  u.expiry = Date.now() + 7 * 86400000;
  await save(id, u, etag);
  return { token };
}
export async function session(header) {
  if (!/^Bearer [a-f0-9]{64}\.[a-f0-9]{64}$/i.test(header)) return;
  const token = header.slice(7),
    id = token.split(".")[0],
    record = await read(id);
  if (
    !record ||
    record.data.session !== hash(token) ||
    record.data.expiry < Date.now()
  )
    return;
  const before = JSON.stringify(record.data);
  let currentEtag = record.etag;
  return {
    accountId: id,
    user: record.data,
    async commit() {
      if (JSON.stringify(record.data) === before) return;
      try {
        const saved = await save(id, record.data, currentEtag);
        if (saved?.etag) currentEtag = saved.etag;
      } catch (e) {
        if (!remote || !isPreconditionError(e)) throw e;
        // Refresh metadata when get() returns a stale or weak HTTP ETag,
        // only retrying if the underlying user document is still unchanged.
        const latest = await read(id);
        if (!latest || JSON.stringify(latest.data) !== before) throw e;
        const meta = await head(id).catch(() => null);
        const saved = await save(id, record.data, meta?.etag || latest.etag);
        if (saved?.etag) currentEtag = saved.etag;
      }
    },
  };
}
export async function reserveSpeech(session, seconds) {
  const day = Math.floor(Date.now() / 86400000);
  const key = "speech-quota";
  const id = hash(session);
  const limit = Number(
    process.env.SMALLEST_DAILY_SECONDS ?? process.env.SARVAM_DAILY_SECONDS ?? 600,
  );
  if (!Number.isFinite(limit)) return false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const record = await read(key);
    const quota =
      record?.data.day === day ? record.data : { day, total: 0, users: {} };
    const used = quota.users[id] || 0;
    if (quota.total + seconds > limit || used + seconds > 120) return false;
    quota.users[id] = used + seconds;
    quota.total += seconds;
    try {
      const meta = remote && record ? await head(key).catch(() => null) : null;
      await save(key, quota, meta?.etag || record?.etag);
      return true;
    } catch (e) {
      if (!isPreconditionError(e) || attempt === 2) throw e;
    }
  }
  return false;
}
