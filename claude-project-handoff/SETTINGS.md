# Project settings

As read on Dec 14, 2026 from the old "Halolidays Party" project. No secret values appear here, and none were found anywhere in the project.

## Repositories attached
- https://github.com/nickg819/halolidays (public, GitHub Pages from `main`, root folder, custom domain halolidays.com, Enforce HTTPS on). Added to the project Dec 8 with Nick's approval.

## Cloud environment
- **Environment:** "Built-in", the default a project uses when no cloud environment is selected. It has no settings and can't be edited.
- **Setup script:** none.
- **Environment variables:** none.
- **Secrets / network secrets:** none.
- **Network:** limited. Package managers and MCP servers allowed; no extra allowed hosts. In practice the shell could not reach halolidays.com (proxy 403) or download from Google or Higgsfield.
- **Other environment on the account:** "Default" (`env_01A6vrZXX4gTKXxCevqJpoiv`), not used by this project.
- **Preinstalled:** Chromium and Playwright (the RSVP branch pins `@playwright/test` 1.63.0 to match it), Node, `gh`.

## Nick's devices used by the project
- **dadsminipc** (Windows mini PC, user `DADmin`): folder `C:\Users\DADmin\Downloads\halolidays-art` approved for the project (holds generated art and `halolidays-trophies-reference.jpg`). Runs the Claude desktop app with the mcp-image MCP server (Nano Banana, `gemini-nano-banana-2.1`). Its Chrome has the Claude extension and is signed in to GoDaddy. Device environment id noted in memory: `env_01K1bagizBnV576kJQNMvaLL`.
- **Mac:** Chrome with the Claude extension, signed in to GitHub. On the Harker network, which blocks halolidays.com.

## Connectors on the account
Connected and enabled in sessions: Figma, Gmail (two installs), Higgsfield (out of credits), Microsoft 365, Mobbin, Sentry, Supabase, novamira-new-branducustom, novamira-nickgassmann-com, novamira-staff-resources, Claude in Chrome.
Connected but off in sessions: Google Calendar, Google Drive, Slack.
Not connected: Atlassian Rovo, Superhuman Mail, Supermetrics (setup incomplete), novamira-branducustoms-co (needs reconnect).
Used by this project: Claude in Chrome (GoDaddy DNS, GitHub Pages settings), Claude Design / artifacts (the canvas), the mcp-image server on dadsminipc via the desktop app. Supabase was picked for the cancelled app, but no Supabase project was ever created.

## Plugins on the account
- `nick-personal-skills` (deslop, my-writing-style, tdd, fantasy football skills). The deslop skill is the one this project uses.
- `mcpmarket-me`
- `design` (critique, accessibility review, UX copy, handoff)

## Models and effort
- This handoff thread ran on Claude Opus 5.5 (`claude-opus-5-5`).
- The coordinator and earlier threads used the project default; the model and effort per thread are not visible from here, and no thread was set to a non-default model or effort.
- RSVP thread subagents (the nine roles) ran as general-purpose subagents on the thread's model.

## Secrets: names and where they would be used
None are set or committed. The cancelled RSVP app would need:
- `SUPABASE_URL` and `SUPABASE_KEY` (the publishable anon key, public by design) in `js/config.js` on branch `claude/project-thread-pz12n4`, plus the URL in both CSPs. Placeholders `[SUPABASE URL]` and `[SUPABASE KEY]` are there now.
- A Supabase host account (email magic link). Its credentials never go in the repo.
