# Design notes

## Direction

Two-colour brutalism, taken from the layout and motion of scrib3.co (structure only, none of its brand, copy or
assets) and shaped to AuditMesh: a near-black ground with a bone second colour for full-bleed bands, all-caps
condensed display type, outlined and stripe-masked type, numbered sections, tickers, a numbered slider, a
press-list of rows and case cards. Red and blue are reserved for the two teams so colour always means mechanism.

## Tokens (`app/globals.css`)

| Token | Dark | Inside `.flip` (bone band) | Use |
|---|---|---|---|
| `bg` `surface` `well` `raise` | `#0a0a0a` `#101010` `#151515` `#1c1c1c` | `#ebe3d5` and darker bone steps | ground, panels, wells, hover |
| `line` `line-strong` | `#2a2a2a` `#454545` | coal at 16% / 45% | hairlines |
| `ink` `mute` `dim` | `#f1ece4` `#a7a29a` (7.9:1) `#85817a` (5.0:1) | `#0a0a0a` `#47433d` `#5e5a53` | text levels |
| `red` / `blue` | `#ff3030` (5.4:1) / `#4473ff` (4.8:1) | `#c81e1e` / `#1d4ed8` | Red Team (mech 0) / Blue Team (mech 1) |
| `acid` `amber` `violet` | `#c9f36a` `#ffb547` `#ad93ff` | | passed and focus / sealed and duplicate / vuln class |

Colour tokens are plain `@theme`, so utilities read `var(--color-*)`. A `.flip` wrapper re-points them and every
component inside it inverts without extra classes (loader, ticker band, active slider card, mobile menu, final CTA).

Type: **Anton** (`.display`, all caps, line-height 0.86) for headlines and big numbers; **Archivo** at 125% width
(`.wide`) for card titles and panel headers; **IBM Plex Mono** (`.caps`, `font-mono`) for labels, data and code.
`.outline-type` strokes glyphs; `.stripe-type` clips moving hazard stripes to glyphs. Radius 0 everywhere.

## Layout

- `.wrap` is the page container (max 1480 px, 12 / 24 / 40 px gutters). Pages own their container so the landing
  can run full-bleed bands.
- No decorative eyebrows, section numbers or filler captions: every label on screen carries data or an action.
  App pages use `PageHead`: a display title that rises out of a mask, a lede and a right-hand stat slot.
- `Frame` is a hairline panel with a wide-caps title; a red or blue square marks a team panel, nothing else.

## Landing sections

Loader counter → hero (three display lines) → live round strip → ticker band of the ten seed vulnerability
classes → validator stats → the two mechanisms drawn at the live emission split → six-step round slider →
defence rows → closed rounds as case cards → top miners with hotkey identicons → bone CTA band. Every figure
comes from telemetry; with no API it is the labelled demo replay.

## Motion (framer-motion, `components/motion.tsx`)

| Where | Motion |
|---|---|
| Landing load | bone loader counts 000→100 % on the first visit of a session, then wipes up (`clipPath`); later visits skip it |
| Route change | page fades and rises 16 px (0.5 s) |
| Hero | lines rise out of masks; on scroll they drift apart slightly and fade |
| Headlines | each line rises from a mask when it enters the viewport |
| Tickers | `VelocityMarquee`: speed follows scroll velocity, direction follows scroll direction |
| Mechanisms | panel widths animate to the on-chain 60 / 40 split |
| Round slider | pan or arrows; spring-snapped track, rolling `01 / 06` counter, progress rule |
| Rows and cards | bone fill wipes up on defence rows; case cards get a pointer-following "View" disc; leader identicon cells stagger in |
| Buttons | magnetic pull, colour fill from below, arrow turns ↗ → → |
| Data | numbers count up; commitments, log lines and metagraph rows animate with `layout` |
| Nav | sliding active pill (`layoutId`), rolling link labels, scroll progress rule under the header, full-screen menu on mobile |

`MotionConfig reducedMotion="user"` and a global `prefers-reduced-motion` rule switch it off; the loader skips its
count in that case.
