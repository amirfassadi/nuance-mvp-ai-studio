# NUANCE Interactive Piano Practice MVP — Implementation Report

## 1. Workspace, Baseline, and AI Studio Compatibility Diff

- **Target workspace**: Temporary development copy corresponding to `amirfassadi/nuance-mvp-ai-studio` (`main`, imported baseline `2067753`, originally matched `amirfassadi/piano` → `feat/interactive-piano-practice` at `8462879`).
- **Existing work reused**:
  - Preserved the existing Next.js 16 / React 19 / TypeScript App Router architecture, NUANCE editorial visual design (`app/globals.css`), 32-piece catalog plus `nuance-sample` (`lib/catalog.ts`), bilingual `fa` (RTL) / `en` (LTR) localization (`lib/i18n.ts`, `components/site-shell.tsx`), discovery URL/filter/history/favorites flow, and the Web Audio synthesis / transport scheduling foundation (`lib/practice-transport.ts`, `lib/practice-data.ts`, `lib/practice-layout.ts`, `components/practice-room.tsx`).
- **Preserved AI Studio import compatibility changes**:
  - `/.nvmrc`: Removed so the AI Studio Node.js 22 runtime governs npm commands cleanly.
  - `/package.json`: `"dev"` set to `"next dev -p 3000 -H 0.0.0.0"` and `"start"` set to `"next start -p 3000 -H 0.0.0.0"` to bind port `3000` inside the preview container.
  - `/next.config.ts`: Set `output: "standalone"`, removed `X-Frame-Options: SAMEORIGIN` so the app renders inside the AI Studio preview iframe, and added `allowedDevOrigins: ["127.0.0.1", "*.run.app", "*.googleusercontent.com"]` so Next.js 16 dev hydration and HMR asset requests are not blocked when accessed through `127.0.0.1` or preview proxy hostnames.
  - `/.env.example`: Documented optional `NEXT_PUBLIC_SITE_URL=`.

---

## 2. Functional Reference Findings (`https://notiran.com/`)

Inspected in headless Chromium at `https://notiran.com/` and `https://notiran.com/?work=fur-elise`. No proprietary scores, code, artwork, or branding were copied.

### Directly observed markup
- `#player` work view exposes `#pieceTitle` (`نت پیانو برای الیزه (Für Elise)`), `#pieceMeta` (`کلاسیک · 3/4 · ۲ صفحه`), score display toggle (`برگه‌ای` / `رولی`), `#waterfallMode` (`آبشار نت`), `#right` / `#left` hand toggles, `#playerSpeed` (`۱۰۰`), `#play` / `#stop`, `#playerSettingsButton` (`ابزارهای تمرین`), `#playerVersionsDirect` (`نسخه‌های دیگر`), and `#performancePiano` (`پیانوی راهنما` 7-octave keyboard with `دو ۱`..`دو ۷` C-octave markers, `.nr-guide-mode` selector, zoom `نمای نزدیک`, and collapse `جمع‌کردن`).
- Hidden `#noteReading` panel contains measure range inputs (`از میزان` / `تا میزان`) and loop checkbox `#nrLoop` (`تکرار بخش`).

### Interactively verified behavior
- Clicking `#waterfallMode` toggles `waterfall-view` class on `body` to switch into the waterfall view.
- Clicking `#playerSettingsButton` opens the arrangement selector showing the active arrangement (`نسخهٔ اصلی · متوسط`), selectable available arrangements (`متوسط: نسخهٔ اصلی`, `سخت: تنظیم ۲`), and an explicit unavailable status (`آسان: به‌زودی`) instead of fabricating a missing arrangement.

### Inferences
- Reference player controls map playback position, tempo percentage, hand isolation, and A–B measure ranges to one piece/arrangement configuration without switching page context.

### Inaccessible or untested features
- Authenticated/paid flows, live microphone/MIDI note recognition, and secondary arrangement (`تنظیم ۲`) playback were not tested (out of MVP scope).

---

## 3. Completed MVP Improvements

### A. Piece and arrangement data (`lib/practice-data.ts`, `components/score-detail.tsx`, `app/practice/nuance-sample/page.tsx`, `app/practice/[slug]/page.tsx`)
- Added `title`, optional `difficulty`, and `source` fields to `PracticeArrangement`, plus `validateArrangement()` and `resolvePracticeSelection(pieceSlug, arrangementId?)`.
- Score detail (`/sheet/nuance-sample`) renders `.arrangement-summary` with the verified arrangement's title, difficulty, meter/BPM, and source without fabricating extra arrangements.
- `/practice/nuance-sample` passes `searchParams.arrangement` to `PracticeRoom`. Unverified catalog pieces (`/practice/havas`) and unknown/invalid arrangement query parameters (`/practice/nuance-sample?arrangement=invalid-setting`) render an honest `UnavailablePractice` notice with zero `.practice-controls` and a safe link back to the verified arrangement or score details.
- `PracticeRoom` keys `PracticeSession` on `${piece.slug}|${arrangement.id}` and calls `halt(true)` on arrangement switches so playback, timers, and `AudioContext` resources reset cleanly.

### B. Musical guidance (`lib/practice-layout.ts`, `components/practice-room.tsx`, `app/globals.css`)
- Added `diatonicStep`, `staffYForDiatonic`, `staffYForPitch`, `ledgerLineSteps` (draws ledger lines on lines only above/below treble & bass staves, including Middle C4), `waterfallNoteLabel`, and `loopOverlayGeometry`.
- Updated `Staff` SVG engraving:
  - Grand staff left bracket, stacked time signature on both staves, explicit `R` / `L` hand tags beside clefs.
  - Groups simultaneous hand notes into chords with shared stems, second-interval horizontal offset (`11px`), and vertically stacked fingerings placed strictly outside staff lines (`y < 94` treble, `y > 286` bass) with white halo stroke so chord fingerings (`r1` + `r1b`) never collide.
  - Visible `.staff-loop-range` band, dashed boundaries, and `A` / `B` badges.
- Updated `Waterfall` and `piano-keyboard`:
  - Each waterfall note block renders explicit `.wf-hand` (`R` or `L`) and available `.wf-finger` (`1`–`5`) inside the bar without ever emitting `"undefined"`.
  - Active white keys display `.key-hand-badge` (`R`, `L`, or `R+L`) alongside color highlights.
  - Removed hidden `display: none` override on `.loop-shade` and added visible `A · <beat>` and `B · <beat>` badges plus `.transport-loop-bar` on the position slider.

### C. Shared synchronization (`components/practice-room.tsx`, `lib/practice-transport.ts`)
- Single authoritative event array (`arrangement.events`) and `position` state drive staff notation + cursor, waterfall blocks + playhead, active keyboard keys, and Web Audio triangle oscillator scheduling.
- Hardened `seek`, `changeTempo`, `setMark`, `clearLoop`, and `visibilitychange` handlers to guard against both `runningRef.current` and async `startupRef.current` states so rapid toggles, mid-note seeking, speed changes (`50%`–`150%` without pitch shift), natural completion at beat `16`, fractional A–B loops, independent hand muting, tab-hide pause, and route exit all stop/clean up `OscillatorNode` sources without stuck notes or parallel voices.

### D. Mobile and accessibility (`components/practice-room.tsx`, `app/globals.css`)
- Forced `dir="ltr"` on musical notation/timeline/keyboard containers (`.practice-score-scroll`, `.practice-stage-scroll`, `.waterfall`, `.piano-keyboard`, `.transport-track`) while keeping `main.practice-page` `dir="rtl"` in Persian and `dir="ltr"` in English.
- Added contained horizontal scroll wrappers (`.practice-score-scroll`, `.practice-stage-scroll` with `.practice-stage-track { min-width: 640px }` under `@media(max-width:700px)`) so score, waterfall, and 40-key keyboard align cleanly on `375px` viewports with zero page-wide overflow.
- All controls have descriptive labels, keyboard focusability (`tabIndex={0}` on scrollable regions, native `<button>`/`<input type="range">` controls), `aria-pressed` states, and visible `:focus-visible` outlines.

---

## 4. Changed / Added Files

- `/PRACTICE_IMPLEMENTATION_REPORT.md` (added)
- `/app/globals.css` (updated)
- `/app/practice/[slug]/page.tsx` (added)
- `/app/practice/nuance-sample/page.tsx` (updated)
- `/components/practice-room.tsx` (updated)
- `/components/score-detail.tsx` (updated)
- `/lib/practice-data.ts` (updated)
- `/lib/practice-layout.ts` (updated)
- `/next.config.ts` (updated — preserved AI Studio compatibility + `allowedDevOrigins`)
- `/package.json` (updated — preserved port 3000 dev/start scripts)
- `/.env.example` (added — preserved optional `NEXT_PUBLIC_SITE_URL`)
- `/.nvmrc` (deleted — AI Studio Node.js 22 compatibility)
- `/tests/discovery.e2e.mjs` (updated)
- `/tests/practice.test.ts` (updated)

---

## 5. Verification Results

All checks were executed directly in `/app/applet` after final code changes:

| Check | Command | Result | Evidence |
| --- | --- | --- | --- |
| ESLint | `npm run lint` | **PASS** | `eslint .` exited `0` (0 errors, 0 warnings). |
| TypeScript | `npm run typecheck` | **PASS** | `tsc --noEmit` exited `0`. |
| Unit tests | `npm test` | **PASS** | `20/20` tests passed (`tests/catalog-discovery.test.ts`, `tests/practice.test.ts`) covering arrangement resolution/validation, ledger lines, waterfall labels, loop geometry, tempo retiming, mid-event slicing, and hand gating. |
| Production build | `env -u NODE_ENV npm run build` | **PASS** | Next.js 16.5.0 built `56/56` static pages plus dynamic `/practice/[slug]` and `/practice/nuance-sample`. |
| Automated Browser E2E (Production `next start`) | `env -u NODE_ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell npm run test:e2e` | **PASS** | Verified full catalog/detail/practice flow, `nuance-sample` arrangement summary, invalid `?arrangement=invalid-setting` rejection, `/practice/havas` rejection, Middle C ledger line, 24 stacked non-overlapping fingerings (`< 94` / `> 286`), waterfall `R`/`L` + finger labels without `"undefined"`, visible A–B loop overlays, play/pause/seek/50%–150% retiming/natural completion/rapid toggles/tab-hide/route cleanup via Web Audio probe (`visual/audio-clock delta: 0.0ms`, `<= 100ms`), and `375px` Persian RTL mobile layout (`scrollWidth === 375`, `A2`..`C6` LTR key order). |
| Interactive Live Dev Verification (Port 3000) | Headless Chromium Playwright script against `http://127.0.0.1:3000` | **PASS** | Verified `/scores` → `/sheet/nuance-sample` → `/practice/nuance-sample` navigation, natural completion at beat 16, rapid toggle safety, mobile `375px` EN/FA `scrollWidth === 375`, Persian RTL page + LTR keyboard, and `0` uncaught `pageerror`s. |
| Physical Speaker / Headphone Audio Output | — | **NOT TESTED** | E2E instrumentation measures browser Web Audio `AudioContext` / `OscillatorNode` clock scheduling (`currentTime`, `start()`, `stop()`); physical acoustic output and hardware speaker/headphone latency are unmeasured in headless Chromium. |
| Reference Live MIDI / Mic Comparison | — | **NOT TESTED** | Intentionally excluded by MVP scope. |

---

## 6. Remaining Product Limitations

- Only one authored study (`nuance-sample`, arrangement `piano-two-hands-c-major-v1`) has full verified notation, timing, and Web Audio synthesis; the remaining 32 catalog pieces keep illustrative previews and honestly report interactive practice as unavailable.
- Audio synthesis uses Web Audio `triangle` oscillators (`AudioContext`) rather than sampled acoustic piano recordings.
- No authentication, payments, PDF score delivery, microphone evaluation, or external MIDI input is implemented.
- `bun.lock` from the upstream import remains in the repository root while builds and scripts run via npm on Node.js 22.

---

## 7. How to Reach and Use the Sample Practice Room

1. Open `/scores` (or search for **NUANCE** / **تمرین نمونهٔ NUANCE**).
2. Open `/sheet/nuance-sample` to inspect the verified arrangement card (**Two-Hand Piano · C Major**) and click **Open interactive practice** (**ورود به تمرین تعاملی**).
3. In `/practice/nuance-sample`:
   - Switch between **Standard score** (**نت استاندارد**) and **Waterfall** (**آبشار نت**).
   - Use **Start / Pause**, **Beginning**, **Measure start**, **Next measure**, or the **Position** slider (`M1–M4`) to scrub anywhere in the 4-measure study.
   - Adjust **Tempo** (`50%`–`150%`) without changing pitch, toggle **Right hand** / **Left hand** isolation independently, and set **A** / **B** loop markers (minimum `0.25` beat apart) with **Clear** to exit loop mode.
