# Store Graphics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Play feature graphic now, and a one-command way to turn raw phone captures into store screenshots.

**Architecture:** One Node script, `mobile/scripts/store-graphics.mjs`, writes an HTML page per image and has headless Edge screenshot it at an exact size. The Kria mark's path is read from `src/components/KriaMark.tsx`, so the art has one source. The fonts come from `assets/fonts`.

**Tech Stack:** Node 26 (ESM, no new dependencies), Microsoft Edge headless (`--headless=new --screenshot`).

**Spec:** `mobile/docs/superpowers/specs/2026-12-29-play-launch-design.md` §3

## Global Constraints

- Feature graphic: `mobile/assets/store/feature-graphic.png`, exactly 1024×500, no transparency. Play rejects alpha.
- Screenshots: `mobile/assets/store/screenshots/NN.png`, exactly 1080×1920, caption above the capture.
- Colours: bg `#0B0B0D`, mark `#FF5404`, seam `#3E403D`, text `#F5F5F5`, text2 `#C6C6CC`. Display type: `ArchivoExtraCondensed-800.ttf`. Body: `Archivo-500.ttf`.
- Feature-graphic headline, exactly: `Play. Compete. Get on the board.` (the app's Welcome copy).
- No commits unless the user asks.

## Review Focus

1. A tall capture (1080×2400) or a short one (720×1280) is scaled to fit inside the frame without stretching. Check: run with one of each.
2. The fonts really load. A silent fallback to a system font would look wrong, so check by eye.
3. Edge isn't installed at the default path: the script says so and names `EDGE_PATH`.
4. An empty captures folder: the script makes the feature graphic and says how to add captures. It doesn't error.
5. The PNG keeps an alpha channel: the script checks the IHDR colour type, and flattens with `uv run --with pillow` if it's RGBA.

These are tooling and image outputs, so they're verified by running the script and inspecting the files, not by unit tests (the TDD exception for generated output).

---

### Task 1: Feature graphic

**Files:**
- Create: `mobile/scripts/store-graphics.mjs`
- Create: `mobile/assets/store/feature-graphic.png` (generated)

**Interfaces:**
- Produces: `node scripts/store-graphics.mjs` (from `mobile/`). Writes the feature graphic, then any framed screenshots (Task 2).

- [ ] **Step 1: Write the script's feature-graphic part.**
  - Find Edge (`EDGE_PATH`, else the two default Windows paths). Read `MARK_BODY_D` and `MARK_BALL` from `KriaMark.tsx` by regex.
  - Write `store-build/feature.html`: 1024×500, the bg colour, `welcome.webp` filling the right ~55% under a left-to-right fade into bg, then on the left the mark (~120px wide) over the headline in three lines.
  - Run Edge: `--headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1024,500 --screenshot=<out> file:///<html>`.
- [ ] **Step 2: Run it and check the output.** `node scripts/store-graphics.mjs`, then read the PNG header. Expected: width 1024, height 500, colour type 2 (RGB). Open the image and check the fonts, the mark and the layout by eye.

### Task 2: Screenshot framer and shot list

**Files:**
- Modify: `mobile/scripts/store-graphics.mjs`
- Create: `mobile/store/README.md`: the shot list, how to capture, how to run
- Create: `mobile/store/screenshots.json`: `[{ "file": "01-welcome.png", "caption": "..." }, …]`, six entries
- Create: `mobile/store/captures/.gitkeep`

**Interfaces:**
- Consumes: Task 1's Edge runner.
- Produces: for each entry whose `captures/<file>` exists, a framed `assets/store/screenshots/<file>`.

- [ ] **Step 1: Write the shot list.**

  | # | File | Screen | Caption |
  |---|---|---|---|
  | 1 | `01-welcome.png` | Welcome | Play. Compete. Get on the board. |
  | 2 | `02-home.png` | Home | Your matches, your rank, your next game |
  | 3 | `03-live.png` | Live scoring on a quick match | Score every point live |
  | 4 | `04-tournament.png` | Tournament details | Find tournaments near you |
  | 5 | `05-profile.png` | Own profile with awards | A record that counts |
  | 6 | `06-quick.png` | New quick match | Host a game in seconds |

- [ ] **Step 2: Write the framing.** 1080×1920 bg. Caption: Archivo ExtraCondensed 800, 84px, `text`, top padding 120, max 2 lines. The capture is scaled with `object-fit: contain` into the box below the caption, with radius 36.
- [ ] **Step 3: Run it with a sample capture.** Use a 1080×2400 dummy PNG made from `welcome.webp` by Edge, in a scratch folder passed as `CAPTURES_DIR`. Expected: a 1080×1920 output with an unstretched image. Then delete the sample output.
