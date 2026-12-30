// The party server (Netlify Server). Players hold a WebSocket to /api/party; see party.mjs for the rest.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getStore } from "@netlify/blobs";
import { onShutdown, upgradeWebSocket } from "@netlify/server";
import { parties } from "./party.mjs";

export const config = { path: "/api/party", includedFiles: ["../../index.html"] };

const page = [join(import.meta.dirname, "../../index.html"), join(process.cwd(), "index.html")].find(existsSync);
if (!page) throw new Error("index.html was not shipped with the server");

let name = "parties";
const store = () => getStore({ name, consistency: "strong" });
const { connect, stop } = parties(readFileSync(page, "utf8"), {
  async load(code) {
    const s = await store().getWithMetadata(code, { type: "json" });
    return s && { data: s.data, etag: s.etag };
  },
  // resolves to the new version, or nothing if somebody else saved in between
  async save(code, data, etag) {
    const r = await store().setJSON(code, data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    return r.modified ? r.etag : undefined;
  },
});

export default async (req, context) => {
  if (req.headers.get("upgrade")?.toLowerCase() != "websocket") return new Response("Connect with a WebSocket", { status: 426 });
  if (context?.deploy?.context && context.deploy.context != "production") name = "parties-preview"; // test deploys stay out of real parties
  const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });
  const line = connect(m => socket.readyState == 1 && socket.send(m), code => socket.close(code));
  socket.onmessage = e => line.message(e.data);
  socket.onclose = line.closed;
  return response;
};

onShutdown(stop);
