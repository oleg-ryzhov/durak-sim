// Plays whole games between bots straight from index.html. Run: node --test
const test = require("node:test"), assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const part = id => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
const ctx = vm.createContext({ console });
vm.runInContext(part("engine") + part("bot") + ";globalThis.api={newGame,legal,act,botMove,BOTS,R,U};", ctx);
const { newGame, legal, act, botMove, BOTS, R, U } = ctx.api;

const view = (G, i, size) => ({ me: i, legal: legal(G, i), trump: G.trump, deck: G.deck.length, table: G.table, hand: G.hands[i],
  passed: G.passed, def: G.def, taking: G.taking, counts: G.hands.map(h => h.length), size, over: G.over });

for (const mode of ["classic", "transfer"]) for (const size of [36, 52]) {
  test(`${mode}, ${size} cards: games finish and no card is lost`, () => {
    for (let g = 0; g < 60; g++) {
      const n = 2 + g % 5, G = newGame(n, mode, size), pub = { gone: new Set(), known: G.hands.map(() => new Set()) };
      let steps = 0;
      while (!G.over) {
        assert.ok(++steps < 5000, "game never ends");
        let moved = false;
        for (let i = 0; i < n && !moved; i++) {
          const a = botMove(view(G, i, size), BOTS[i % 5], 3, pub);
          if (a) moved = act(G, i, a);
        }
        assert.ok(moved, "nobody can move");
        const cards = [...G.deck, ...G.hands.flat(), ...G.table.flatMap(p => p.d == null ? [p.a] : [p.a, p.d])];
        assert.equal(new Set(cards).size, cards.length);
        assert.equal(cards.length + G.out, size);
      }
    }
  });
}

test("others can throw in while the defender is still answering", () => {
  const G = newGame(3, "classic", 52);
  Object.assign(G, { hands: [[0, 1], [20, 21, 22, 23], [13, 5]], table: [], passed: [], att: 0, starter: 0, def: 1, trump: 51 });
  assert.ok(act(G, 0, { t: "atk", c: 0 }));
  assert.equal(R(13), R(0));
  assert.ok(legal(G, 2).cards[13].atk);
  assert.ok(!legal(G, 2).cards[5].atk);
  assert.ok(!legal(G, 2).done);
});

test("whoever holds the lowest trump goes first", () => {
  for (let g = 0; g < 300; g++) {
    const G = newGame(2 + g % 5, "classic", g % 2 ? 36 : 52);
    const trumps = G.hands.flat().filter(c => U(c) === U(G.trump)).sort((a, b) => R(a) - R(b));
    if (!trumps.length) { assert.equal(G.first, null); continue; }
    assert.equal(G.first, trumps[0]);
    assert.ok(G.hands[G.att].includes(G.first));
  }
});
