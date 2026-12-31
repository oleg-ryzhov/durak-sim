// Bots should win, and look sensible doing it. Run: node --test
const test = require("node:test"), assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const part = id => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
const ctx = vm.createContext({ console });
vm.runInContext(part("engine") + part("bot") + ";globalThis.api={newGame,legal,act,think,odd,solve,BOTS,R,U};", ctx);
const { newGame, legal, act, think, odd, BOTS, R, U } = ctx.api;

const card = s => "shdc".indexOf(s.at(-1)) * 13 + +s.slice(0, -1) - 2; // "14s" is the ace of spades
const cards = s => s.split(" ").filter(Boolean).map(card);
const see = (G, i, size) => ({ me: i, mode: G.mode, size, legal: legal(G, i), trump: G.trump, deck: G.deck.length, table: G.table, hand: G.hands[i], passed: G.passed,
  def: G.def, att: G.att, starter: G.starter, taking: G.taking, counts: G.hands.map(h => h.length), over: G.over });
const nothing = n => ({ gone: new Set(), known: Array.from({ length: n }, () => new Set()) });
// a table early in the game with hearts as trumps: seat 0 holds `hand`, the rest is dealt at random
function early(hand, o) {
  for (;;) {
    const G = newGame(4, "classic", 52), used = new Set([...cards(hand), card("9h"), ...(o.table || []).flatMap(q => q.d == null ? [q.a] : [q.a, q.d])]);
    const rest = [...Array(52).keys()].filter(c => !used.has(c)).sort(() => Math.random() - .5);
    Object.assign(G, { trump: card("9h"), hands: [cards(hand), rest.splice(0, 6), rest.splice(0, 6), rest.splice(0, 6)], table: [], att: 0, starter: 0, def: 1, ...o });
    G.deck = [card("9h"), ...rest];
    return G;
  }
}
const everyBot = f => { for (const lvl of [3, 4, 5]) for (const p of BOTS) for (let k = 0; k < 4; k++) f(lvl, p); };
const choose = (G, p, lvl) => think(see(G, 0, 52), p, lvl, nothing(4), 12);

test("nobody opens with a trump, a king or an ace while holding low cards", () => everyBot((lvl, p) => {
  const a = choose(early("2h 3h 5s 7d 13c 14s", {}), p, lvl);
  assert.ok(["5s", "7d"].map(card).includes(a.c), `${p.name} level ${lvl} led ${R(a.c)} of suit ${U(a.c)}`);
}));
test("with only trumps in hand, the lowest one goes", () => everyBot((lvl, p) => {
  assert.equal(choose(early("4h 7h 10h 11h 13h 14h", {}), p, lvl).c, card("4h"));
}));
test("nobody throws in a trump early, not even to somebody who is taking", () => everyBot((lvl, p) => {
  for (const o of [{ table: [{ a: card("5s"), d: card("8s") }] }, { table: [{ a: card("5s"), d: null }], taking: true }])
    assert.equal(choose(early("5h 8h 10c 11d 12s 13c", o), p, lvl).t, "done");
}));
test("a small card is beaten with the smallest plain card, not with a trump, and never taken", () => everyBot((lvl, p) => {
  const G = early("2h 7s 12s 14h 10c 4d", { table: [{ a: card("5s"), d: null }], att: 3, starter: 3, def: 0 }), a = choose(G, p, lvl);
  assert.deepEqual([a.t, a.c], ["def", card("7s")]);
}));

test("two players, no deck: a won position is always won", () => {
  // random endings; a slow, separate search says which ones seat 0 can force
  for (let g = 0; g < 60; g++) {
    const pool = [...Array(52).keys()].sort(() => Math.random() - .5), G = newGame(2, "classic", 52);
    Object.assign(G, { trump: pool[9], deck: [], hands: [pool.slice(0, 4), pool.slice(4, 8)], table: [], att: 0, starter: 0, def: 1 });
    const pub = { gone: new Set(pool.slice(8)), known: [new Set(), new Set()] }, copy = JSON.parse(JSON.stringify(G));
    // brute force: can seat 0 force a win?
    const memo = new Map();
    const worth = G => {
      if (G.over) return G.loser < 0 ? .5 : +(G.loser != 0);
      const k = JSON.stringify([G.att, G.def, G.taking, G.table, G.hands]);
      if (memo.has(k)) return memo.get(k);
      memo.set(k, .5);
      const i = G.table.some(q => q.d == null) && !G.taking ? G.def : 1 - G.def, L = legal(G, i), xs = [];
      const go = m => { const N = JSON.parse(JSON.stringify(G)); if (act(N, i, m)) xs.push(worth(N)); };
      for (const c of G.hands[i]) { if (L.cards[c].atk) go({ t: "atk", c }); L.cards[c].beat.forEach(k => go({ t: "def", c, k })); }
      if (L.take) go({ t: "take" }); if (L.done) go({ t: "done" });
      const x = i ? Math.min(...xs) : Math.max(...xs);
      memo.set(k, x);
      return x;
    };
    if (worth(copy) != 1) continue;
    for (let s = 0; s < 80 && !G.over; s++) {
      const i = G.table.some(q => q.d == null) && !G.taking ? G.def : 1 - G.def;
      assert.ok(act(G, i, think(see(G, i, 52), BOTS[2], i ? 3 : 5, pub, 20)));
      for (let c = 0; c < 52; c++) if (!G.hands.flat().includes(c) && !G.table.some(q => q.a == c || q.d == c)) pub.gone.add(c); // everyone saw the discards
    }
    assert.equal(G.loser, 1, "threw away a won game");
  }
});

test("level 3 to 5 bots play whole games without a strange move", () => {
  for (const [mode, size, n, lvl] of [["classic", 52, 4, 4], ["transfer", 36, 3, 4], ["transfer", 52, 5, 3], ["classic", 36, 2, 5]]) {
    const G = newGame(n, mode, size), pub = nothing(n);
    for (let s = 0; s < 3000 && !G.over; s++) {
      let moved = false;
      for (let i = 0; i < n && !moved; i++) {
        const v = see(G, i, size), a = think(v, BOTS[i % 5], lvl, pub, 6);
        if (!a) continue;
        assert.ok(!odd(v, a), `${mode} ${size}: ${JSON.stringify(a)} from ${v.hand} on ${JSON.stringify(v.table)}, trump ${v.trump}`);
        moved = act(G, i, a);
      }
      assert.ok(moved);
    }
    assert.ok(G.over);
  }
});
