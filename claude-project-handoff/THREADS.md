# Threads

Five threads existed in the old project. Dates are Pacific. Every branch below is pushed to GitHub. No thread had unpushed commits that this handoff could find: each finished thread's PRs merged or closed from pushed branches, and the old threads' containers can't be reached from here to check for stray local work.

| Thread | Status | Branch | PRs |
|---|---|---|---|
| Host the invite on halolidays.com | Done, resolved Dec 9 | none of its own; pushed straight to `main` (commits `fc1d5ca`, `d74d116`) | none |
| Polish the invite mockups | Done (not marked resolved) | [claude/project-thread-7lom4b](https://github.com/nickg819/halolidays/tree/claude/project-thread-7lom4b) | [PR 2](https://github.com/nickg819/halolidays/pull/2), [PR 3](https://github.com/nickg819/halolidays/pull/3), [PR 4](https://github.com/nickg819/halolidays/pull/4), all merged |
| Build RSVPs and food signups | Cancelled, resolved Dec 9 | [claude/project-thread-pz12n4](https://github.com/nickg819/halolidays/tree/claude/project-thread-pz12n4) | [PR 1](https://github.com/nickg819/halolidays/pull/1), draft, closed unmerged |
| Move party date to Dec 31 | Done, resolved Dec 10 | [claude/project-thread-osxicj](https://github.com/nickg819/halolidays/tree/claude/project-thread-osxicj) | [PR 5](https://github.com/nickg819/halolidays/pull/5), [PR 6](https://github.com/nickg819/halolidays/pull/6), both merged |
| Hand off project to new account | This thread | [claude-project-handoff](https://github.com/nickg819/halolidays/tree/claude-project-handoff) | [PR 7](https://github.com/nickg819/halolidays/pull/7) "Claude project handoff" |

## Host the invite on halolidays.com
- **Purpose:** put the invite on halolidays.com so it can be reused every year.
- **Did:** built the static site layout (`YYYY/` folders, `set-current.sh`, `CNAME`, noindex). Pushed the Classic Card first (Dec 8), then swapped to the Framed Card (Garland) once Nick picked it. Set GoDaddy DNS in Chrome on dadsminipc. Fixed HTTPS on Dec 9 by re-adding the custom domain in Pages settings (Mac Chrome), then turned on Enforce HTTPS. Made the address link to Google Maps. Scheduled one check-in (see SCHEDULED-TASKS.md).
- **Learned:** Claude can't create repos, change repo visibility or call the Pages API; Nick does those clicks. A Pages cert fails to issue if the domain is added before DNS points at GitHub; re-adding it fixes that. The Harker content filter blocks halolidays.com on the Mac, so a failed load there is not proof the site is down. The cloud shell can't reach halolidays.com either (proxy 403).
- **Unfinished:** nothing.

## Polish the invite mockups
- **Purpose:** an "impeccable" design pass over the five canvas mockups, then follow-up edits to the chosen Framed Card.
- **Did:** polished all five mockups (Dec 8). Added watercolor trophies generated from Nick's reference photo (PR 2), the white elephant line (PR 2), the host line and copy cuts (PR 3), and the responsive desktop layout (PR 4). Kept PR 1 mergeable after each change and told the RSVP thread what moved.
- **Learned:** the original trophy photo clashed with the watercolor card; a watercolor redraw fit. Keep the canvas and `2026/index.html` in sync, then run `./set-current.sh 2026` to regenerate the root page.
- **Unfinished:** PR 4 caps the card at 960px, not the 1200px Nick asked for; Nick hasn't said whether to widen it. The canvas has no desktop version of the Framed Card.

## Build RSVPs and food signups (cancelled)
- **Purpose:** RSVPs and an open food signup list on the invite, plus a private host page, using the nine-role process.
- **Did:** Researcher report, setup values, three stories (approved), nine role agents and a PreToolUse guard hook (`.claude/agents/`, `.claude/hooks/role-guard.mjs`), blueprint v1 (approved and locked), scaffold, five features built in parallel, tests (154 unit, 59 Playwright e2e, 68 database checks), Validator and Security Auditor passes. Opened draft PR 1. Wrote blueprint v2 (build fixes and review hardening) for approval.
- **Learned:** GitHub Pages can't store form data, so a backend is required. The role agents can't load in cloud sessions (the nested claude CLI isn't signed in), so roles ran as general-purpose subagents and the orchestrator checked each diff against its manifest by hand. The CSP needs a hash of the inline module script, so any edit to that script must update the hash.
- **Unfinished:** cancelled by Nick on Dec 9 ("cancelling this part of the site"). PR 1 closed unmerged, branch kept. If revived: approve blueprint v2; Nick creates the Supabase project and host login; fill `js/config.js` and both CSPs; rebase onto current `main` (it predates PRs 2 to 6) and widen the panels for the 960px desktop card.

## Move party date to Dec 31
- **Purpose:** change the party date, then the time.
- **Did:** PR 5 changed the date to Thursday, Dec 31, 2026 (kept 4 PM) on the site and the Garland mockup. PR 6 changed the time to 2 PM. Both merged after Nick picked Merge on a card.
- **Learned:** date text appears in both `2026/index.html` and the generated root `index.html`, plus the canvas mockup.
- **Unfinished:** nothing.

## Hand off project to new account
- **Purpose:** move everything worth keeping into the repo before the old Claude account closes.
- **Did:** this folder.
- **Unfinished:** see the "Things to download yourself" list in HANDOFF.md.
