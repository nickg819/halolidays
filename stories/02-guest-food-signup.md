# Story 2: Guest signs up to bring food

As a guest, I want to see what food is still needed and claim something, so we don't end up with five desserts.

## Acceptance criteria
1. Given the invite page, when I reach the food section, then I see the categories the host set up (for example Appetizer, Side, Dessert, Drinks), each with how many are needed and what people have already signed up to bring, with first name and dish.
2. Given a category still has open spots, when I tap Sign up, enter my name and the dish, and send, then the signup is saved and appears in that category right away.
3. Given a category is full, when I view it, then it shows Full and the Sign up button is gone.
4. Given two guests claim the last spot at the same moment, when both send, then only one is saved and the other sees "That one just filled up" with the list refreshed.
5. Given I signed up from this phone or browser, when I view the list, then my signups show Edit and Remove. Editing changes the dish; removing frees the spot.
6. Given I want to bring something not in any category, when I tap Something else, then I can add a dish under Other, which has no limit.
7. Given the save fails, when I send, then I see an error with Try again and my typed dish stays.
8. Food signup does not require an RSVP first.

## Edge cases
- Host lowers a category's count below the number already signed up: existing signups stay; the category shows Full.
- Host deletes a category that has signups: those signups move to Other.
- Same guest signs up for several categories: allowed.
- Dish text empty or over 80 characters: blocked with a short error.
- Signups by other guests cannot be edited or removed by me.

## Out of scope
- Recipes, allergen tagging, quantities or serving sizes.
- Reminders before the party.
- Assigning dishes to guests (guests choose; host can edit in Story 3).
