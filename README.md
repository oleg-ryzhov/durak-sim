# Durak

The Russian card game Durak in a single web page. Play against bots or with friends. English and Russian.

## Play

- **Solo:** open the page, choose opponents and a bot level, and press Start. No internet needed. An unfinished game is saved in the browser, so you can continue it later.
- **With friends:** create a party and send the invite link or the 4-digit code. Internet needed. Bots can fill the empty seats. The party lives on the server, so anyone, the host included, can lock their phone or switch apps: others can still join and play, a bot fills in after 20 seconds, and you return to your seat when you come back.
- **Offline:** press "Download to play offline" in the menu, or download [`index.html`](index.html) from this repository, and open the file in a browser. The hosted page also works offline after the first visit and can be installed as an app.

Both variants are included: classic (podkidnoi) and perevodnoi, with 36 or 52 cards.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The whole game: rules, bots, card art, styles |
| `netlify/server/party.mjs` | Parties: who is in, who may do what, saving and reconnecting. Runs the rules and bots from `index.html` |
| `netlify/server/index.mjs` | Connects the parties to Netlify Server (WebSockets) and Netlify Blobs (storage) |
| `netlify.toml`, `package.json` | Netlify settings and the two packages the server uses |
| `sw.js` | Keeps the hosted page working offline |
| `manifest.webmanifest`, `icon-*.png` | Let the hosted page be installed as an app |
| `tests/engine.test.js` | Plays full games between bots and checks that no card is lost |
| `tests/bots.test.js` | Bots play sensibly: no early trumps, no strange moves, and won endings are won |
| `tests/party.test.js` | Joining, leaving, a missing host, closing a party and server restarts |

The page has no build step: for solo games, any static host will do. Parties need the server, so to host your own copy with parties, import this repository into Netlify. A downloaded copy plays its parties through the public site; change `SERVER` in `index.html` to use yours.

## Develop

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Parties need `npm install` and `npx netlify dev` instead (Node.js 24). Run the tests with Node.js 22 or later:

```bash
node --test
```

## Credits

- Card art: [Vector Playing Cards](https://github.com/notpeter/Vector-Playing-Cards), public domain.
- Parties run on [Netlify Server](https://docs.netlify.com/build/server/).

## License

[MIT](LICENSE). Free to use, change, share and sell, as long as the copyright and license notice stays with it. The credits above keep their own terms.
