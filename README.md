# Babi Ngepet

Run: `npx serve .` (or `python3 -m http.server 8000`), then open the printed address.
Do not open index.html directly from disk: textures need a server.

Build: `npx -p typescript@5.6.3 tsc src/game.ts --target es2019 --lib dom,es2019 --strict --outDir js`
