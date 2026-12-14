# Coordinator chat digest

The project chat could not be exported, so this is a detailed digest built from the chat and every thread. Times are Pacific (Nick is in San Jose); the platform logs are UTC, so an evening Pacific message can carry the next day's UTC date. Nick's own words are quoted where they set a rule or decision.

## Nick's preferences and standing rules

- **Extremely concise reports.** Lead with the result.
- **No em or en dashes, no AI-tell phrasing.** Run the deslop skill (`nick-personal-skills:deslop`) on any copy.
- **Never invent event details.** Use [PLACEHOLDERS] for anything Nick hasn't given.
- **Re-read the canvas files before editing.** Nick hand-edits them.
- **Ask before merging, with a decision card.** Every merge to `main` goes live on halolidays.com. PRs 3, 4, 5 and 6 were each merged after Nick picked "Merge" on a card. (PR 6's final report says "It was merged without asking you on a card first", but the thread log shows Nick picked "Merge PR 6" on the card at 11:22 AM Dec 10 before the merge. Either way, the rule is: card first.)
- **Image style:** no text or watermarks in generated images; match each mockup's palette.
- **Feature work uses the nine-role process** in `INSTRUCTIONS.md`. Nick: "When we get back to building this app I want this to be the process." Bring Nick the stories, the blueprint, the PR and any blocker; everything else goes on the checklist.
- **Browser use:** when Claude opened GoDaddy in the desktop app's built-in browser instead of Chrome, Nick asked "did you do it in chrome on dadsminipc or are you going rogue somewhere else?" Say exactly which browser and machine you are using, and prefer the one Nick names.

## Timeline of decisions

### Dec 8 (evening)
- **Project brief (Nick's first message).** Event facts: Halolidays 2026, Friday Jan 1, 2027 at 4 PM, Casa Gassmann, 1820 Foxworthy Ave, San Jose 95124, family competitions with two trophies (tall gold cup, small silver loving cup). Open: host names, RSVP name and phone, reply-by date, what to bring. Five 390-wide mockups on the Claude Design canvas. Image generation setup on dadsminipc. Working rules above.
- **Domain.** Nick: "i added a new domain do godaddy: halolidays.com", then "i want to host this invite on godaddy annually", then "we can build it and use github pages". Decision: host on GitHub Pages with GoDaddy DNS, one folder per year so it can be reused every year. Rejected: GoDaddy's own hosting (Nick redirected to Pages himself).
- **Repo.** Nick created `nickg819/halolidays` and sent the link (sessions can't create repos). Site pushed with the Classic Card as a stand-in. Nick made the repo public and turned on Pages; Claude set the GoDaddy DNS in Chrome on dadsminipc after Nick signed in there.
- **"Impeccable pass."** Nick asked for a polish pass over the canvas. All five mockups were polished: 2027 added to dates, curly apostrophes, trimmed empty space, placeholders added, nothing invented.
- **Nine-role process.** Nick pasted the agent-roles baseline prompt and said to use it when app work resumes. Saved to project instructions.
- **Next step mix-up.** Nick asked "the nine role process starts with choosing a design?" The coordinator had blurred the invite design choice and the app process. Correct answer: the nine-role process starts with the Researcher. Keep the two tracks separate.
- **App scope.** Nick: "rsvps would be great, so would food assignments or signups". Started the RSVP thread.
- **Backend: Supabase** (picked on a decision card). Rejected: Google Sheet plus Apps Script, because of weaker access control and harder testing. Reason for Supabase: guests can't read or change others' replies, and it fits the process's test and migration steps. Caveat: the free tier pauses after a week idle.
- **Stories approved** ("ok these look good"), with two answers: "guests can add any dish" (open food list, not host-set categories) and guests see all dishes and who is bringing them.
- **Base design: Framed Card.** Nick: "framed card is what we will go with for a base design". Rejected: Classic Card (the stand-in recommended by the hosting thread), Ski Lodge, Cozy Sweater, Party Poster. The live site switched to the Framed Card; the RSVP UI was told to match it.
- **Blueprint v1 approved** ("approved") and locked. PR 1 opened as a draft with all checks passing. Blueprint v2 (fixes found during the build) was sent for approval and never approved.
- **Trophies and app look.** Nick: "Find a way to incorporate the trophies image into this layout. Also what's the actual web app going to look like?" The trophy photo didn't fit the watercolor card, so a watercolor version was generated from the reference photo and added (PR 2). Phone screenshots of the app were sent (in `library/rsvp-app/screens/`).

### Dec 9
- **White elephant.** Nick: "add a white elephant $40 max limit". Added to PR 2.
- **"merge and deploy it"**: PR 2 merged.
- **Copy cuts.** Nick: "Family Competitions two trophies line is not needed, remove it. Hosted by Theresa and Nick... remove the rsvp lines ... remove the bring the whole family line". Trophy art kept, caption removed; hosts set. PR 3 merged via card.
- **Responsive.** Nick: "make it responsive up to 1200px wide... right now it is mobile sized on a desktop web browser". PR 4: two-column card on desktop, but capped at 960px, not 1200px. Claude told Nick "say if you want it wider"; Nick merged it via card without asking for wider. Still an open question.
- **SSL.** Nick: "fix the ssl". GitHub had never issued the certificate (domain was added before DNS pointed at GitHub). Nick picked the Mac Chrome on a card, signed in to GitHub, and the custom domain was re-added. Nick then found the site blocked at work: "halolidays doesnt work here, i think it is blocked". Cause: the Harker content filter, not the site. Enforce HTTPS was turned on once the cert issued; Nick confirmed "it works fine".
- **App cancelled.** Nick: "cancelling this part of the site". PR 1 closed unmerged, branch kept. Do not rebuild it unless Nick asks.

### Dec 10
- **Date.** Nick: "update the date to Dec. 31". Now Thursday, Dec 31, 2026; time kept at 4 PM. PR 5 merged via card.
- **Time.** Nick: "change the time to 2pm". PR 6 merged via card.

### Dec 14
- **Account move.** Nick is moving to a new Claude account; this project can't be transferred and will be rebuilt from the repo. This handoff folder is the result.

## Things Nick said not to do (or undid)
- Don't invent event details; use placeholders.
- Don't merge without a decision card.
- Don't rebuild the RSVP and food signup app unless Nick asks (cancelled Dec 9).
- Don't keep the trophies caption, the RSVP lines or "Bring the whole family" on the invite.
- Don't use dashes (em or en) or AI-sounding copy.
- Don't drift between browsers or machines without saying which one.

## Open questions
1. RSVP name and phone, reply-by date, and what to bring are still unknown. Nick removed the RSVP lines from the invite on Dec 9, so it's unclear whether any RSVP info should return to the page.
2. Desktop width: Nick asked for "responsive up to 1200px"; the card tops out at 960px. Ask whether he wants it wider.
3. The canvas Garland mockup is phone-only; the desktop layout exists only in the repo.
4. RSVP app: cancelled. If revived, blueprint v2 needs approval and Supabase setup is Nick's to do.
5. The bracketed values in the project instructions were never filled in.
