import { once } from "node:events";
let base = process.env.BASE_URL;
if (!base) {
  process.env.TESTING = "1";
  const app = (await import("./server.mjs")).default;
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  server.unref();
}
export { base };
export async function post(path, body, token) {
  const r = await fetch(base + "/api/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = JSON.parse((await r.text()).trim().split("\n").at(-1));
  if (!r.ok) throw Error(data.error);
  return data;
}
export const mint = async (profile) =>
  (await post("eval/token", profile)).token;
