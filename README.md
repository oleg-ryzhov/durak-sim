# Durak

The Russian card game Durak in a single web page. Play against bots or with friends. English and Russian.

## Play

- **Solo:** open the page, choose opponents and a bot level, and press Start. No internet needed. An unfinished game is saved in the browser, so you can continue it later.
- **With friends:** create a party and send the invite link or the 4-digit code. Internet needed. Bots can fill the empty seats.
- **Offline:** press "Download to play offline" in the menu, or download [`index.html`](index.html) from this repository, and open the file in a browser. The hosted page also works offline after the first visit and can be installed as an app.

Both variants are included: classic (podkidnoi) and perevodnoi, with 36 or 52 cards.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The whole game: rules, bots, card art, styles and networking |
| `sw.js` | Keeps the hosted page working offline |
| `manifest.webmanifest`, `icon-*.png` | Let the hosted page be installed as an app |
| `tests/engine.test.js` | Plays full games between bots and checks that no card is lost |

There is no build step. To host it, serve this folder from any static host over HTTPS.

## Develop

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Run the tests with Node.js 18 or later:

```bash
node --test
```

## Credits

- Card art: [Vector Playing Cards](https://github.com/notpeter/Vector-Playing-Cards), public domain.
- Networking: [PeerJS](https://peerjs.com) 1.5.4, MIT License. Its licence text is included in `index.html`. Parties connect through the public PeerJS server.

## License

[MIT](LICENSE). Free to use, change, share and sell, as long as the copyright and license notice stays with it. The credits above keep their own terms.
