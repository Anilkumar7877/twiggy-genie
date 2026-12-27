import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { specs, commerce, profile } from "./commerce.mjs";
import { account, session } from "./storage.mjs";
import { chat } from "./agent.mjs";
import { transcribe } from "./speech.mjs";
const app = express();
app.disable("x-powered-by");
app.use(express.static("public"), express.json({ limit: "12kb" }));
app.get("/", (req, res) => res.redirect("/index.html"));
app.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (
    req.headers.origin &&
    new URL(req.headers.origin).host !== req.headers.host
  )
    return res.sendStatus(403);
  next();
});
app.post(["/api/signup", "/api/login", "/api/eval/token"], async (req, res) => {
  const login = req.path.endsWith("token")
    ? null
    : z
        .object({
          email: z.string().email().max(254),
          password: z.string().min(10).max(128),
        })
        .parse(req.body);
  const p = req.path.endsWith("login") ? null : profile.parse(req.body);
  try {
    res.json(await account(p, login));
  } catch (e) {
    res.status(400).json({
      error:
        "Could not create session. Check credentials or try another email.",
    });
  }
});
app.get("/api/voice", (req, res) =>
  res.json({ enabled: !!process.env.SMALLEST_API_KEY }),
);
app.all("/mcp", (req, res, next) =>
  req.method === "POST" ? next() : res.sendStatus(405),
);
app.use(async (req, res, next) => {
  const s = await session(req.headers.authorization);
  if (!s) return res.status(401).json({ error: "Sign in again" });
  res.locals.s = s;
  next();
});
app.post(
  "/api/transcribe",
  express.raw({ type: "application/octet-stream", limit: 960000 }),
  transcribe,
);
app.post("/mcp", async (req, res) => {
  const { user, commit } = res.locals.s;
  const server = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
  for (const [name, [description, inputSchema, outputSchema]] of Object.entries(
    specs,
  )) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: z.object(inputSchema).strict(),
        outputSchema: z.object(outputSchema),
      },
      async (args) => {
        try {
          const data = commerce(user, name, args);
          await commit();
          return {
            structuredContent: data,
            content: [{ type: "text", text: JSON.stringify(data) }],
          };
        } catch (e) {
          return {
            isError: true,
            content: [{ type: "text", text: message(e) }],
          };
        }
      },
    );
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.post("/api/chat", async (req, res) => {
  const { user, commit } = res.locals.s;
  const result = chat(
    user,
    z.string().trim().min(1).max(500).parse(req.body.text),
    z.enum(["auto", "en", "hi"]).optional().parse(req.body.lang),
  );
  await commit();
  res.type("application/x-ndjson");
  for (const call of result.trace) res.write(JSON.stringify({ call }) + "\n");
  for (const word of result.reply.match(/\S+\s*/g) || []) {
    res.write(JSON.stringify({ word }) + "\n");
    await new Promise((r) => setTimeout(r, 8));
  }
  res.end(
    JSON.stringify({ ...result, cart: commerce(user, "view_cart") }) + "\n",
  );
});
app.get("/api/events", (req, res) => {
  const u = res.locals.s.user;
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  let last;
  function emit() {
    const o = commerce(u, "track_order");
    if (o.status !== last) {
      last = o.status;
      res.write("data: " + JSON.stringify(o) + "\n\n");
    }
  }
  if (!u.orders.length) return res.end();
  emit();
  const timer = setInterval(emit, 1000);
  const end = setTimeout(() => res.end(), 15000);
  res.on("close", () => {
    clearTimeout(end);
    clearInterval(timer);
  });
});
app.post("/api/profile", async (req, res) => {
  const { user, commit } = res.locals.s;
  const cityOnly = req.body?.city && Object.keys(req.body).length === 1;
  user.profile = profile.parse(
    cityOnly
      ? {
          ...user.profile,
          city: req.body.city,
          address: undefined,
          lat: undefined,
          lng: undefined,
        }
      : req.body,
  );
  user.lines = {};
  delete user.pending;
  delete user.chatId;
  delete user.requestLimit;
  delete user.selection;
  delete user.browsing;
  delete user.awaitBudget;
  await commit();
  res.json({ ok: true });
});
app.post("/api/logout", async (req, res) => {
  res.locals.s.user.expiry = 0;
  await res.locals.s.commit();
  res.json({ ok: true });
});
app.post("/api/:tool", async (req, res) => {
  const { user, commit } = res.locals.s;
  const data = commerce(user, req.params.tool, req.body);
  await commit();
  res.json(data);
});
function message(e) {
  return e instanceof z.ZodError
    ? "Invalid input: " + e.issues[0].path.join(".")
    : e.name === "Error" && e.message.length < 120
      ? e.message
      : "Request failed. Refresh and retry.";
}
app.use((e, req, res, next) => res.status(400).json({ error: message(e) }));
export default app;
if (!process.env.TESTING && !process.env.VERCEL) {
  const port = process.env.PORT || 3210;
  app.listen(port, "127.0.0.1", () =>
    console.log(`Twiggy Genie listening on http://127.0.0.1:${port}`),
  );
}
