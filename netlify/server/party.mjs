// Parties: who is in, who may do what, and when the bots play for somebody.
// The rules, the bots and the table itself come from index.html, so they exist only once.
// Nothing here knows about Netlify: index.mjs passes in the storage and the connections.
import vm from "node:vm";

const MIN = 60e3, HOUR = 60 * MIN;
const KEEP = 24 * HOUR; // a party nobody opened for a day is over
const GONE = 5 * MIN; // away this long in the lobby: not dealt in
const HANG = 90e3; // an away player's connection is dropped after this, so the server can sleep
const EMPTY = 5 * MIN; // a party with no connections leaves memory after this; it stays saved

export function parties(html, { load, save, log = console.error }) {
  const part = id => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
  const newRoom = vm.runInThisContext(`(function(push){${part("engine")}${part("bot")}${part("room")}
    rollouts=70; // one server plays every party's bots, so they think a little shorter here
    return{nextMove,start,doAct,viewFor,leader,pack,unpack,AWAY,LEAD,BOTS,stop(){clearTimeout(botTimer);},
      get G(){return G},set G(x){G=x},get players(){return players},set players(x){players=x},
      get cfg(){return cfg},set cfg(x){cfg=x},get code(){return code},set code(x){code=x},set speed(x){speed=x}};
  })`);
  const rooms = new Map(); // code -> promise of a room, or of null

  const person = q => q.bot == null;
  const int = (x, lo, hi, or) => Number.isInteger(x) && x >= lo && x <= hi ? x : or;
  const who = m => ({ name: String(m.name ?? "").slice(0, 14), skill: int(m.skill, 0, 5, 0), skin: int(m.skin, 0, 4, 0) });

  function make(etag) {
    const room = newRoom(() => push(room));
    return Object.assign(room, { etag, lines: new Map(), dirty: false, saving: null, dead: false });
  }

  // ---- storage. Each save names the version it replaces. If another server instance has taken the
  // party over (this happens while a new version is published), the save fails and we let it go.
  function keep(room) {
    room.dirty = true;
    return room.saving ??= (async () => {
      while (room.dirty) {
        room.dirty = false;
        try {
          const etag = await save(room.code, room.over ? { over: true } : { ...room.pack(), at: Date.now() }, room.etag);
          if (!etag) { drop(room, 1012); break; }
          room.etag = etag;
        } catch (e) { log("could not save party", e); break; }
      }
      room.saving = null;
    })();
  }
  // forget a party in memory; players still connected reconnect and find it in storage
  function drop(room, why) {
    if (room.dead) return;
    room.dead = true;
    room.stop();
    rooms.delete(room.code);
    for (const line of room.lines.values()) line.close(why);
    room.lines.clear();
  }
  async function find(code) {
    if (!/^\d{4}$/.test(code)) return null;
    if (!rooms.has(code)) {
      const p = (async () => {
        const s = await load(code);
        if (!s || s.data.over || Date.now() - s.data.at > KEEP) return null;
        const room = make(s.etag), now = Date.now();
        room.unpack(s.data);
        for (const q of room.players) if (person(q)) { q.on = false; if (!q.left) q.away = now; }
        keep(room); // claims it
        return room;
      })();
      rooms.set(code, p);
      p.then(r => r || rooms.delete(code), () => rooms.delete(code));
    }
    const room = await rooms.get(code);
    return room && !room.over && !room.dead ? room : null;
  }
  async function create(m) {
    for (let k = 0; k < 40; k++) {
      const code = String(1000 + Math.random() * 9000 | 0);
      if (rooms.has(code)) continue;
      let done;
      rooms.set(code, new Promise(r => done = r));
      try {
        const s = await load(code);
        if (!s || s.data.over || Date.now() - s.data.at > KEEP) {
          const room = make(s?.etag), c = m.cfg || {}, deck = c.deck == 36 ? 36 : 52, top = deck == 36 ? 6 : 8;
          const max = int(c.max, 2, top, top);
          room.code = code;
          room.cfg = { mode: c.mode == "transfer" ? "transfer" : "classic", deck, max, min: int(c.min, 2, max, 2), auto: !!c.auto };
          room.speed = int(m.speed, 0, 2, 1);
          room.players = [{ id: m.id, ...who(m), on: true }];
          done(room);
          return room;
        }
      } catch (e) { rooms.delete(code); done(null); throw e; }
      rooms.delete(code); done(null);
    }
    return null;
  }

  // ---- people
  function push(room) {
    if (room.dead || room.over) return;
    room.nextMove();
    room.players.forEach((q, i) => person(q) && room.lines.get(q.id)?.send({ t: "view", v: room.viewFor(i) }));
    keep(room);
  }
  function soon(room, ms, f) { setTimeout(() => room.dead || room.over || f(), ms).unref?.(); }
  function arrive(room, q) {
    // the game waited while nobody was looking, so the others' time away starts now
    if (!room.players.some(p => person(p) && p.on)) for (const p of room.players) if (person(p) && !p.left) p.away = Date.now();
    q.on = true; q.away = null; q.left = false;
  }
  function depart(room, q) {
    if (!q.on) return;
    q.on = false; q.away = Date.now();
    soon(room, room.AWAY + 100, () => q.on || push(room)); // a bot takes over
    soon(room, room.LEAD + 100, () => q.on || push(room)); // someone else may run the party
  }
  function end(room, except) {
    for (const [id, line] of room.lines) if (id != except) { line.send({ t: "end", m: "The host closed the party." }); line.close(1000); }
    room.lines.clear();
    room.over = true;
    room.stop();
    keep(room).then(() => rooms.delete(room.code));
  }
  function leave(room, id) {
    const i = room.players.findIndex(q => person(q) && q.id == id), q = room.players[i];
    if (!q) return;
    room.lines.delete(id);
    if (!i || !room.players.some(p => p != q && person(p) && !p.left)) return end(room, id);
    if (room.G) Object.assign(q, { on: false, left: true, away: 0 }); // a bot plays on at once
    else room.players.splice(i, 1);
    push(room);
  }
  const seated = room => room.players = room.players.filter((q, i) => !i || !person(q) || (!q.left && (q.on || Date.now() - q.away < GONE)));

  function join(room, m, line) {
    let q = room.players.find(p => person(p) && p.id == m.id);
    if (!q) {
      if (room.G) return "That game has already started.";
      if (room.players.length >= room.cfg.max) seated(room);
      if (room.players.length >= room.cfg.max) return "That party is full.";
      room.players.push(q = { id: m.id, on: false });
    }
    const old = room.lines.get(m.id);
    if (old && old != line) { old.send({ t: "end", m: "This party is open in another tab." }); old.close(1000); }
    room.lines.set(m.id, line);
    Object.assign(q, who(m));
    arrive(room, q);
    if (!room.G && room.cfg.auto && room.players.length == room.cfg.max) room.start();
  }

  function obey(room, id, m, line) {
    const i = room.players.findIndex(q => person(q) && q.id == id), q = room.players[i], G = room.G;
    if (!q) return;
    if (m.t == "away") {
      depart(room, q);
      const at = q.away;
      soon(room, HANG, () => !q.on && q.away == at && room.lines.get(id) == line && line.close(1000));
    } else if (m.t == "back") arrive(room, q);
    else if (m.t == "skill") q.skill = int(m.s, 0, 5, 0);
    else if (m.t == "act") {
      const a = m.a || {};
      if (!G || !["atk", "def", "xfer", "take", "done"].includes(a.t)) return;
      room.doAct(i, { t: a.t, c: int(a.c, 0, 51, -1), k: int(a.k, 0, 5, -1) });
    } else if (room.leader() != i) return;
    else if (m.t == "speed") room.speed = int(m.n, 0, 2, 1);
    else if (m.t == "bot" && !G && room.BOTS[m.i]) {
      const k = room.players.findIndex(p => p.bot === m.i);
      if (k >= 0) room.players.splice(k, 1);
      else if (room.players.length < room.cfg.max) room.players.push({ id: "bot" + m.i, name: room.BOTS[m.i].name, bot: m.i, level: int(m.n, 1, 5, 3), on: true });
    } else if (m.t == "level" && !G) {
      const b = room.players.find(p => p.bot === m.i);
      if (b) b.level = int(m.n, 1, 5, 3);
    } else if (m.t == "start" && !G) { seated(room); room.start(); }
    else if (m.t == "again" && G?.over) { room.G = null; seated(room); room.start(); }
    else if (m.t == "lobby" && G) { room.G = null; seated(room); }
    else return;
    push(room);
  }

  // One connection. `send` takes a string and `shut` a close code; returns what to call for each event.
  function connect(send, shut) {
    const line = { send: m => { try { send(JSON.stringify(m)); } catch {} }, close: c => { try { shut(c); } catch {} } };
    let room, id, queue = Promise.resolve(), gone = false, count = 0, since = 0;
    const refuse = m => { line.send({ t: "end", m }); line.close(1000); };
    async function handle(text) {
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (!m || gone) return;
      if (m.t == "ping") return line.send({ t: "pong" });
      if (m.t == "leave") {
        const r = await find(String(m.code));
        if (r) leave(r, m.id);
        return line.close(1000);
      }
      if (room) return void (room.lines.get(id) == line && obey(room, id, m, line));
      if ((m.t != "create" && m.t != "join") || !/^[\w-]{6,64}$/.test(m.id)) return;
      let r;
      try { r = m.t == "create" ? await create(m) : await find(String(m.code)); }
      catch (e) { log("could not open party", e); return line.close(1011); } // the page tries again
      if (!r) return refuse(m.t == "create" ? "The party server is busy. Try again soon." : "No party with that code.");
      const no = join(r, m, line);
      if (no) return refuse(no);
      room = r; id = m.id;
      push(room);
      if (gone) closed(); // it hung up while we were looking
    }
    function closed() {
      gone = true;
      if (!room || room.dead || room.lines.get(id) != line) return;
      room.lines.delete(id);
      const q = room.players.find(p => person(p) && p.id == id), r = room;
      if (q?.on) { depart(r, q); push(r); }
      if (!r.lines.size) setTimeout(() => r.lines.size || r.over || keep(r).then(() => r.lines.size || drop(r)), EMPTY).unref?.();
    }
    return {
      message(text) {
        const now = Date.now();
        if (now - since > 1000) { since = now; count = 0; }
        if (++count > 40 || typeof text != "string" || text.length > 2000) return;
        queue = queue.then(() => handle(text)).catch(e => log("party message failed", e));
      },
      closed: () => { queue = queue.then(closed); },
    };
  }

  // before this instance stops: save every party, then let its players move to the next instance
  async function stop() {
    const all = (await Promise.all([...rooms.values()])).filter(Boolean);
    await Promise.all(all.map(r => { r.stop(); return keep(r); }));
    all.forEach(r => drop(r, 1012));
  }
  return { connect, stop, rooms };
}
