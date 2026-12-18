// A stand-in for the real worker, so the simulation's AI path can be proved to work
// without a passcode, a key, or a cent spent.
import { createServer } from "node:http";
let calls = 0;
createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  if (req.url?.startsWith("/check")) return res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ ok: true, model: "stand-in" }));
  calls++; console.log(`call ${calls}: ${req.method} ${req.url}`);
  res.writeHead(200, { ...cors, "content-type": "text/event-stream" });
  res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: "Standing in for Claude." } })}\n\n`);
  res.write(`event: message_stop\ndata: {"type":"message_stop"}\n\n`);
  res.end();
}).listen(8799, () => console.log("stub on 8799"));
process.on("SIGTERM", () => { console.log(`stub saw ${calls} calls`); process.exit(0); });
