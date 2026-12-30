// Runs the party server with pretend connections and storage. Run: node --test
const test = require("node:test"), assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const wait = ms => new Promise(r => setTimeout(r, ms));

function storage() {
  const all = new Map(); let n = 0;
  return { all,
    load: async code => { const s = all.get(code); return s ? { data: JSON.parse(s.text), etag: s.etag } : null; },
    save: async (code, data, etag) => {
      if (all.get(code)?.etag != etag) return;
      all.set(code, { text: JSON.stringify(data), etag: "v" + ++n });
      return "v" + n;
    } };
}
async function server(store) { return (await import("../netlify/server/party.mjs")).parties(html, { ...store, log: assert.ifError }); }
function person(srv, id) {
  const p = { id, v: null, end: null, shut: null };
  const c = srv.connect(s => { const m = JSON.parse(s); if (m.t == "view") p.v = m.v; if (m.t == "end") p.end = m.m; }, code => { p.shut = code; c.closed(); });
  p.say = m => { c.message(JSON.stringify(m)); return wait(5); };
  p.drop = () => { c.closed(); return wait(5); };
  p.join = code => p.say({ t: "join", code, id, name: id });
  return p;
}
async function party(srv, cfg = {}) {
  const h = person(srv, "host-1");
  await h.say({ t: "create", id: h.id, name: "Host", speed: 0, cfg: { mode: "classic", deck: 36, min: 2, max: 6, ...cfg } });
  return h;
}

test("guests see bots, the start, and the party closing", async () => {
  const srv = await server(storage()), h = await party(srv), g = person(srv, "guest-1");
  await g.join(h.v.code);
  await h.say({ t: "bot", i: 1, n: 3 });
  assert.deepEqual(g.v.names, ["Host", "guest-1", "Anya"]);
  assert.ok(!g.v.game && !g.v.host && h.v.host);
  await g.say({ t: "start" });
  assert.ok(!g.v.game, "only the host starts");
  await h.say({ t: "start" });
  assert.ok(g.v.game);
  assert.equal(g.v.me, 1);
  assert.ok(!JSON.stringify(g.v).includes("host-1"), "ids stay secret");
  await h.say({ t: "lobby" });
  assert.ok(!g.v.game);
  await h.say({ t: "leave", code: h.v.code, id: h.id });
  assert.equal(g.end, "The host closed the party.");
  const late = person(srv, "guest-2");
  await late.join(g.v.code);
  assert.equal(late.end, "No party with that code.");
  await srv.stop();
});

test("people can join and play while the host is away, and the host comes back", async () => {
  const srv = await server(storage()), h = await party(srv), a = person(srv, "guest-1");
  const code = h.v.code;
  await h.drop();
  await a.join(code);
  assert.deepEqual(a.v.on, [false, true]);
  const h2 = person(srv, "host-1");
  await h2.join(code);
  await h2.say({ t: "start" });
  assert.ok(a.v.game);
  await h2.drop();
  const n = a.v.gid;
  if (a.v.att == 1) await a.say({ t: "act", a: { t: "atk", c: +Object.keys(a.v.legal.cards).find(c => a.v.legal.cards[c].atk) } });
  assert.equal(a.v.gid, n);
  const h3 = person(srv, "host-1");
  await h3.join(code);
  assert.ok(h3.v.game && h3.v.host);
  assert.equal(h3.v.gid, n);
  await srv.stop();
});

test("a guest who leaves is replaced by a bot at once; the last person leaving ends the party", async () => {
  const store = storage(), srv = await server(store), h = await party(srv), g = person(srv, "guest-1"), k = person(srv, "guest-2");
  await g.join(h.v.code); await k.join(h.v.code);
  await h.say({ t: "start" });
  await g.say({ t: "leave", code: h.v.code, id: g.id });
  assert.deepEqual(h.v.on, [true, false, true]);
  assert.ok(h.v.game);
  await h.say({ t: "lobby" });
  assert.deepEqual(h.v.names, ["Host", "guest-2"]);
  await h.say({ t: "leave", code: h.v.code, id: h.id });
  assert.ok(JSON.parse(store.all.get(h.v.code).text).over);
  await srv.stop();
});

test("a party survives a server restart, even in the middle of a game", async () => {
  const store = storage(), one = await server(store), h = await party(one), g = person(one, "guest-1"), code = h.v.code;
  await g.join(code);
  await h.say({ t: "start" });
  const hand = [...g.v.hand], gid = g.v.gid;
  await one.stop();
  assert.equal(g.shut, 1012);
  const two = await server(store), g2 = person(two, "guest-1");
  await g2.join(code);
  assert.deepEqual([g2.v.hand, g2.v.gid], [hand, gid]);
  await two.stop();
});

test("when two servers overlap, the newer one wins and players are sent to it", async () => {
  const store = storage(), one = await server(store), h = await party(one), code = h.v.code;
  const two = await server(store), g = person(two, "guest-1");
  await g.join(code);
  await h.say({ t: "bot", i: 0, n: 1 }); await wait(10);
  assert.equal(h.shut, 1012);
  const h2 = person(two, "host-1");
  await h2.join(code);
  assert.deepEqual(h2.v.names, ["host-1", "guest-1"]);
  await one.stop(); await two.stop();
});

test("the same seat in a second tab closes the first; nonsense is ignored", async () => {
  const srv = await server(storage()), h = await party(srv), h2 = person(srv, "host-1");
  await h2.join(h.v.code);
  assert.equal(h.end, "This party is open in another tab.");
  for (const m of [null, 5, {}, { t: "act" }, { t: "bot", i: 99 }, { t: "act", a: { t: "def", c: "constructor", k: 0 } }, { t: "level", i: 1, n: 1e9 }]) await h2.say(m);
  assert.deepEqual(h2.v.names, ["host-1"]);
  await h2.say({ t: "bot", i: 1, n: 1e9 }); await h2.say({ t: "start" });
  assert.equal(h2.v.levels[1], 3);
  await h2.say({ t: "act", a: { t: "def", c: "constructor", k: 0 } });
  await h2.say({ t: "act", a: { t: "atk", c: -7 } });
  assert.ok(h2.v.game);
  await srv.stop();
});
