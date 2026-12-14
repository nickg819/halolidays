# Project library

Everything in the old project's library and its one artifact, with where the copy lives in this folder.

## Project files (`/mnt/project-files/`)

| Original path | Copy in repo | Notes |
|---|---|---|
| rsvp-app/research.md | [library/rsvp-app/research.md](library/rsvp-app/research.md) | Researcher's repo map for the RSVP app |
| rsvp-app/setup-values.md | [library/rsvp-app/setup-values.md](library/rsvp-app/setup-values.md) | Proposed bracketed values for the nine-role process |
| rsvp-app/01-guest-rsvp.md | [library/rsvp-app/01-guest-rsvp.md](library/rsvp-app/01-guest-rsvp.md) | Story 1 (approved) |
| rsvp-app/02-guest-food-signup.md | [library/rsvp-app/02-guest-food-signup.md](library/rsvp-app/02-guest-food-signup.md) | Story 2 (approved, open food list) |
| rsvp-app/03-host-manage.md | [library/rsvp-app/03-host-manage.md](library/rsvp-app/03-host-manage.md) | Story 3 (approved) |
| rsvp-app/blueprint-v1.md | [library/rsvp-app/blueprint-v1.md](library/rsvp-app/blueprint-v1.md) | Locked blueprint. v2 draft is only on branch `claude/project-thread-pz12n4` at `docs/blueprint/v2.md` |
| rsvp-app/screens/1-rsvp-form.png | [library/rsvp-app/screens/1-rsvp-form.png](library/rsvp-app/screens/1-rsvp-form.png) | Phone screenshot, sample names |
| rsvp-app/screens/2-rsvp-sent.png | [library/rsvp-app/screens/2-rsvp-sent.png](library/rsvp-app/screens/2-rsvp-sent.png) | |
| rsvp-app/screens/3-food.png | [library/rsvp-app/screens/3-food.png](library/rsvp-app/screens/3-food.png) | |
| rsvp-app/screens/4-host.png | [library/rsvp-app/screens/4-host.png](library/rsvp-app/screens/4-host.png) | |
| invite-previews/desktop-1440.png | [library/invite-previews/desktop-1440.png](library/invite-previews/desktop-1440.png) | PR 4 preview, desktop |
| invite-previews/phone-390.png | [library/invite-previews/phone-390.png](library/invite-previews/phone-390.png) | PR 4 preview, phone |

All files were small enough to copy, images included.

## Artifact: "Halolidays 2026" design canvas
- Link (old account): https://claude.ai/artifact/Fwu6VeSyR5vQyHtbhoefhz, slug `790a3596-dafb-4d38-af12-698c55072e49`, version `1796930509-7494` (last updated Dec 10, 2026).
- Type: Claude Design canvas. It stores no data beyond its files, so there is nothing to export as JSON or CSV.
- Copied source: [library/canvas-halolidays-2026/project/](library/canvas-halolidays-2026/project/) holds `Main.dc.html`, `Lodge.dc.html`, `Sweater.dc.html`, `Garland.dc.html`, `Poster.dc.html` and `canvas.json` (board positions and sizes), byte for byte.
- Copied images: [library/canvas-halolidays-2026/assets/](library/canvas-halolidays-2026/assets/) holds all 14 canvas images, named `<asset id>.jpg`. The mockups reference them as `/_blob/<asset id>`.

| Mockup | Images used (asset id) |
|---|---|
| Garland.dc.html (Framed Card, the live design) | `11c360e8...` watercolor trophies (same file as `2026/img/trophies.jpg`), `1823731e...` dessert table under garland |
| Main.dc.html (Classic Card) | `4f968e9f...` trophy photo, `72d46a70...` ornaments, `1a8a8088...` holly |
| Lodge.dc.html (Ski Lodge Poster) | `1a1e1fa0...` lodge landscape, `ec6c7093...` cocoa mugs, `9243fc17...` gifts and fireplace, `1d430cd9...` tree |
| Sweater.dc.html (Cozy Sweater) | `4b33f5fe...` living room, `57aa194c...` cocoa and cookies, `725dc8ec...` stockings |
| Poster.dc.html (Party Poster) | `dace7801...` village |
| (not used by any mockup) | `1ba60480...` tall lodge illustration |

To rebuild the canvas on the new account: create a new Claude Design canvas, upload each image from `assets/`, put the five `.dc.html` files and `canvas.json` under `project/`, and replace each `/_blob/<old id>` with the new asset URL. The canvas also loads its type's runtime (`support.js` and the `artifact-type/` files); those belong to the canvas type, not to this project, and were not copied.

Note: `2026/img/dessert-table.jpg` in the repo is a different crop or size from canvas asset `1823731e...`; both came from `halolidays-garland-table.jpg` on dadsminipc.

## Not copied (download yourself if you want them)
- Original full-size art on dadsminipc in `C:\Users\DADmin\Downloads\halolidays-art` (including `halolidays-trophies-reference.jpg`, `halolidays-trophies-watercolor.jpg`, `halolidays-garland-table.jpg`). That folder is on your own machine, so it stays with you; nothing to do unless you want a backup.
- The canvas's rendered look and version history. Only the current version was copied. Open the canvas link and export or screenshot anything you want before the account closes.
