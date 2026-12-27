import { put, get } from "@vercel/blob";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const random = () => randomBytes(32).toString("hex");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const derive = promisify(scrypt);
const remote = !!process.env.VERCEL;
if (!remote) mkdirSync(".local", { recursive: true });
async function read(key) {
  if (remote) {
    const result = await get(key, { access: "private", useCache: false });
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
  return {
    accountId: id,
    user: record.data,
    async commit() {
      if (JSON.stringify(record.data) !== before)
        await save(id, record.data, record.etag);
    },
  };
}
export async function reserveSpeech(session, seconds) {
  const day = Math.floor(Date.now() / 86400000);
  const key = "speech-quota";
  const record = await read(key);
  const quota =
    record?.data.day === day ? record.data : { day, total: 0, users: {} };
  const id = hash(session);
  const used = quota.users[id] || 0;
  const limit = Number(process.env.SARVAM_DAILY_SECONDS ?? 600);
  if (
    !Number.isFinite(limit) ||
    quota.total + seconds > limit ||
    used + seconds > 120
  )
    return false;
  quota.users[id] = used + seconds;
  quota.total += seconds;
  await save(key, quota, record?.etag);
  return true;
}
