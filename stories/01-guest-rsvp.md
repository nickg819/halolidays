# Story 1: Guest RSVPs

As a guest who opened the invite link, I want to say whether my household is coming and how many of us, so the hosts can plan.

## Acceptance criteria
1. Given the invite page, when I scroll to the reply section, then I see a form with: name (required), answer Going / Maybe / Can't go (required), number of people including me (required when Going or Maybe, 1 to 20), and an optional note.
2. Given I filled the form correctly, when I tap Send, then my reply is saved for this year's party and I see a confirmation that repeats my answer and party size.
3. Given I chose Can't go, when I send, then party size is not asked and is saved as 0.
4. Given a required field is empty or party size is out of range, when I tap Send, then nothing is saved and the field shows a short error.
5. Given I already replied from this phone or browser, when I open the invite again, then I see my saved reply with a Change reply button instead of a blank form.
6. Given I tap Change reply, edit, and send, then my existing reply is updated, not duplicated.
7. Given the save fails (offline or server error), when I tap Send, then I see an error with a Try again button and my typed answers stay in the form.
8. Given the reply-by date has passed, when I open the invite, then the form still works and shows "Replies were due [RSVP DATE]". (Host can still use late replies.)

## Edge cases
- Two people in one household reply from different phones: both are saved; the host sees both and can delete one.
- Same name typed twice from different devices: saved as two replies, not merged.
- Name with accents, apostrophes or emoji: saved and shown as typed.
- Very long note: capped at 300 characters with a counter.
- Double tap on Send: one reply saved.
- Guest clears browser data: they can no longer edit from that device; a new reply creates a new row the host can clean up.
- JavaScript off: the section shows a text fallback "Text [RSVP PHONE] to reply."

## Out of scope
- Guest accounts, passwords, or email/SMS confirmations.
- A public list of who is coming.
- Per person meal choices or dietary forms (the optional note covers it).
- Kids vs adults counts.
