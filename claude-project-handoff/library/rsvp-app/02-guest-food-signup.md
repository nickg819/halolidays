# Story 2: Guest signs up to bring food

As a guest, I want to see what everyone is bringing and add my own dish, so we get a good spread without too many repeats.

## Acceptance criteria
1. Given the invite page, when I reach the food section, then I see every dish signed up so far, each with the first name of who is bringing it, newest last.
2. Given I tap Add a dish, enter my name and the dish, and send, then the dish is saved and appears in the list right away.
3. Given I added dishes from this phone or browser, when I view the list, then my dishes show Edit and Remove. Editing changes the dish text; removing takes it off the list.
4. Given the save fails, when I send, then I see an error with Try again and my typed dish stays.
5. Given no one has signed up yet, when I view the section, then I see "No dishes yet. Be the first."
6. Food signup does not require an RSVP first.

## Edge cases
- Same dish added twice by different guests: both are saved and shown.
- Same guest adds several dishes: allowed.
- Dish text empty or over 80 characters: blocked with a short error.
- Double tap on send: one dish saved.
- Dishes added by other guests cannot be edited or removed by me.
- Guest clears browser data: they can no longer edit that dish; the host can.

## Out of scope
- Host-set categories or limits.
- Recipes, allergen tagging, quantities or serving sizes.
- Reminders before the party.
