const { configuration, register, stop, active } = require("../lib/push.cjs");
let recent = [];
module.exports = async function handler(req, res) {
  res.setHeader("Content-Type","application/json");
  res.setHeader("Cache-Control","no-store");
  const reply = (status, data = {ok:false}) => {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  };
  try {
    const config = configuration();
    if (req.method === "GET") return reply(200,{key:config?.publicKey ?? null});
    if (!config) return reply(503);
    if (!["POST","DELETE"].includes(req.method)) return reply(405);
    if (req.headers.origin !== "https://zugmonitor.de" || req.headers.host !== "zugmonitor.de") return reply(403);
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? "")) return reply(415);
    if (Number(req.headers["content-length"]) > 4096) return reply(413);
    let body;
    try {
      const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      if (!raw || Buffer.byteLength(raw) > 4096) return reply(413);
      body = JSON.parse(raw);
    } catch { return reply(400); }
    if (req.method === "DELETE") {
      if (!await stop(body?.token)) return reply(400);
      return reply(200,{ok:true});
    }
    if (body?.kind === "status") return reply(200,{active:await active(body.token)});
    const now = Date.now();
    recent = recent.filter(t => t > now - 60000);
    if (recent.length >= 6) return reply(429);
    recent.push(now);
    const watch = await register(body, config);
    return watch ? reply(201,{ok:true,...watch}) : reply(400);
  } catch (error) {
    // Never log a queue payload, subscription or upstream error message.
    console.warn("Push request failed", error?.constructor?.name, Number(error?.statusCode) || 0);
    return reply(503);
  }
};
