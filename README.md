# Schlittle

**Live:** https://schlittle.web.app (Deploy automatisch bei jedem Push auf `main`, siehe DEPLOY.md)

Skeleton-Rennspiel der Wintersportreihe (Schwester von Aufwindle). Vite + Three.js, Vanilla JS.

- `npm install`, `npm run dev` (Vorschau), `npm run build`
- Steuerung nur Tastatur: Leertaste im Takt anschieben, ↓ aufspringen, ← → lenken, ↑ Aero
- `src/sim` Bahn + Physik (ohne Three.js, headless testbar: `node tests/sim.mjs`)
- `src/game` Szene, Sonnenstand Wien, Sound · `src/main.js` Menü/HUD
- Testhilfen per URL: `?auto&bot`, `&x=4` Zeitraffer, `&s=1000` Startpunkt, `&h=13` Uhrzeit Wien
