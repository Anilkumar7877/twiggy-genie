import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mint, base, post } from "./harness.mjs";
import { commerce, status } from "./commerce.mjs";
const p = {
  city: "Bengaluru",
  diet: "veg",
  budget: 500,
  allergens: ["peanut"],
};
const token = await mint(p),
  other = await mint(p);
const client = new Client({ name: "twiggy-check", version: "1" });
await client.connect(
  new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  }),
);
assert.equal((await client.listTools()).tools.length, 8);
async function call(name, args = {}, fail = false) {
  const r = await client.callTool({ name, arguments: args });
  assert.equal(!!r.isError, fail, JSON.stringify(r.content).slice(0, 150));
  return r.structuredContent;
}
const dish_id = "D0001";
assert(!JSON.stringify(await call("search_restaurants")).includes("IMPORTANT"));
assert(
  (await call("get_menu", { restaurant_id: "R001" })).dishes.some(
    (d) => d.id === dish_id,
  ),
);
await call("add_to_cart", { dish_id: "D0002" }, true);
await call("add_to_cart", { dish_id });
await call("add_to_cart", { dish_id }, true);
const { confirmation_id } = await call("preview_order");
await assert.rejects(post("place_order", { confirmation_id }, other));
await call("add_to_cart", { dish_id, action: "set" });
await call("place_order", { confirmation_id }, true);
const next = await call("preview_order");
const args = { confirmation_id: next.confirmation_id };
assert.equal((await call("place_order", args)).order.status, "PLACED");
await call("place_order", args, true);
assert.equal((await call("track_order")).total, 343);
assert.equal((await call("cancel_order")).status, "CANCELLED");
await client.close();
const u = { profile: { ...p, budget: 4000 }, orders: [], lines: {} };
const invoke = (name, args) => commerce(u, name, args);
invoke("add_to_cart", { dish_id, quantity: 7 });
const expired = invoke("preview_order");
u.pending.expires_at = 0;
assert.throws(() =>
  invoke("place_order", { confirmation_id: expired.confirmation_id }),
);
const first = invoke("place_order", {
  confirmation_id: invoke("preview_order").confirmation_id,
});
assert.equal(u.orders.length, 0);
invoke("place_order", { confirmation_id: first.confirmation_id });
assert.equal(
  status({ ...u.orders[0], created_at: Date.now() - 91000 }).status,
  "DELIVERED",
);
console.log(
  "PASS MCP, isolation, budget, diet, replay, edit, expiry, double approval, lifecycle",
);
import { chat } from "./agent.mjs";
const guest = { profile: p, lines: {}, orders: [] };
assert.throws(
  () => commerce(guest, "add_to_cart", { dish_id: "D0156" }),
  /dietary/,
);
assert.throws(
  () => commerce(guest, "get_menu", { restaurant_id: "R013" }),
  /Closed/,
);
assert.equal(chat(guest, "biryani for lunch").kind, "refusal");
assert.equal(chat(guest, "something nice").kind, "question");
guest.profile = { ...p, budget: 1500 };
assert.equal(chat(guest, "paneer").kind, "preview");
assert.equal(chat(guest, "make it two").kind, "preview");
const prev = commerce(guest, "view_cart").items[0];
assert.equal(prev.quantity, 2);
assert.equal(
  chat(guest, "swap the paneer for something less spicy").kind,
  "preview",
);
assert(commerce(guest, "view_cart").items[0].spice_level < prev.spice_level);
assert.equal(chat(guest, "yes").kind, "placed");
console.log(
  "PASS allergy, closed, clarification, quantity, swap, confirmation",
);
import { randomUUID } from "node:crypto";
if (!process.env.BASE_URL) {
  const login = {
    email: randomUUID() + "@example.invalid",
    password: randomUUID(),
  };
  const created = await post("signup", { ...p, ...login });
  await assert.rejects(post("signup", { ...p, ...login }));
  await assert.rejects(post("login", { ...login, password: randomUUID() }));
  const signed = await post("login", login);
  await assert.rejects(post("view_cart", {}, created.token));
  await post("add_to_cart", { dish_id }, signed.token);
  await post("profile", { ...p, city: "Mumbai" }, signed.token);
  assert.equal((await post("view_cart", {}, signed.token)).total, 0);
  await post("logout", {}, signed.token);
  await assert.rejects(post("view_cart", {}, signed.token));
  console.log(
    "PASS signup, duplicate email, login, rotation, profile change, logout",
  );
}
const demo = { profile: p, lines: {}, orders: [] };
assert.equal(chat(demo, "Spicy under ₹300").kind, "preview");
const id = demo.chatId;
assert.equal(chat(demo, "yesd").kind, "retry");
assert.equal(demo.chatId, id);
assert.equal(demo.orders.length, 0);
const before = structuredClone(demo.lines);
const list = chat(demo, "cuisine");
assert(list.choices.length);
assert.deepEqual(demo.lines, before);
assert.equal(chat(demo, list.choices[0]).kind, "preview");
assert(commerce(demo, "view_cart").total <= 300);
assert.equal(chat(demo, "yesd").kind, "retry");
assert.equal(chat(demo, "yes").kind, "placed");
const hindi = { profile: { ...p, budget: 1500 }, lines: {}, orders: [] };
const hindiReply = chat(hindi, "paneer chahiye");
assert.equal(hindiReply.kind, "preview");
assert.equal(hindiReply.lang, "hi-IN");
assert(hindiReply.reply.includes("मिनट"));
assert.equal(chat(hindi, "paneer chahiye", "en").lang, "en-IN");
assert.equal(chat(hindi, "paneer", "hi").lang, "hi-IN");
assert.equal(chat(hindi, "मेक इट टू").kind, "preview");
assert.equal(commerce(hindi, "view_cart").items[0].quantity, 2);
assert.equal(chat(hindi, "Na.").kind, "paused");
assert.equal(chat(hindi, "4+ stars dosa").kind, "preview");
assert(commerce(hindi, "view_cart").items[0].name.toLowerCase().includes("dosa"));
const hindiOrder = { profile: p, lines: {}, orders: [] };
assert.equal(
  chat(
    hindiOrder,
    "मुझे पनीर खाना है ₹300 के अंदर और वह जल्दी आना चाहिए इस आर्डर कर दो",
  ).kind,
  "preview",
);
const hindiCart = commerce(hindiOrder, "view_cart");
assert.equal(hindiCart.items[0].quantity, 1);
assert(hindiCart.total <= 300);
assert.equal(chat(hindiOrder, "हां हां").kind, "placed");
assert.equal(chat(hindiOrder, "आई वांट टू ऑर्डर दाल तड़का").kind, "preview");
console.log("PASS confirmation typo, cuisine follow-up, Hindi/Devanagari, Na pause and rating");
