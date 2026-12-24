# Rush Hour Studio

A fast, modern digital companion and printable card studio for the classic **6×6 physical ThinkFun Rush Hour** board game.

**[Live Demo](https://davidmetcalfe.github.io/rush-hour-studio/)**

<kbd>
  <img width="1280" height="793" alt="image" src="https://github.com/user-attachments/assets/b8c2cd04-096f-4953-a29c-2871d9dfba25" />
</kbd>

## Features

- **Reverse-BFS Puzzle Engine (in a Web Worker):** Generates guaranteed-solvable puzzles from **Beginner (4–9 moves)** all the way up to **Grandmaster (30+ moves)** using a 36-bit split bitboard solver, cluster maximization, and redundant-car pruning — zero UI lag.
- **Built for the Physical Board:**
  - Supports both **Modern (default, ThinkFun — Silver & Beige)** and **Vintage (Binary Arts — Black & Tan)** 16-piece color configurations, switchable anytime from **Box & Settings** or the header edition badge.
  - Orientation-aware color labels (full words like `YELLOW`, `ORANGE`, and `PURPLE` on horizontal vehicles, compact tags on vertical vehicles).
  - Setup coordinates (`A–F` / `1–6`) and a colored piece checklist for quick setup next to the board.
  - "Lost Piece" toggles and piece-count limits in Settings.
- **Digital Tabletop Mode:** Large interactive SVG board with pointer dragging, arrow-key movement, fullscreen focus mode, progressive single-move hints (re-solved live from your current board position), step-by-step animated solution playback, and solved history saved in `localStorage`.
- **Deck & Print Studio:**
  - Print fresh sheets or your saved print queue.
  - **US Letter** and **A4** paper sizes.
  - **4-up Large Cards** (2×2) or **9-up Pocket Tray Cards (2.5" × 3.5")** with crop marks sized to fit the physical board's card drawer.
  - **Full Color** or **B&W Grayscale** desaturated vehicle SVGs with clear short color labels (`RED`, `MINT`, `ORG`, `YLW`, `BLUE`, etc.).
  - **Solutions:** Fronts only, Companion Solution Key page, or **Double-Sided Duplex** with column-mirrored backs.
  - Per-card **QR Codes** encoding the exact puzzle state in the URL hash — scanning opens progressive hints directly for that card with no backend needed.
- **Puzzle Maker ("Stump Dad" Mode):** Drag and drop pieces to design your own challenges with live solvability and optimal-move feedback, custom titles, creator credit, share links, and print queue support.

## Local Development

```bash
npm install
npm run dev       # start local dev server
npm test          # run Vitest unit tests
npm run build     # typecheck & build to dist/
npm run preview   # preview the production build locally
```

## Deploy to GitHub Pages (Free)

1. Push this repository to GitHub on branch `main`.
2. In your repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) builds and deploys `dist/` automatically on every push to `main`. Once live, QR codes printed from that URL work from any phone!

## License

Licensed under the [MIT License](LICENSE).

## Disclaimer

Unofficial fan-made companion tool. Rush Hour is a trademark of ThinkFun / Ravensburger.
