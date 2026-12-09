# Story 3: Host sees replies and manages food

As the host, I want one private page with every reply and signup, so I know the headcount and what food is coming, and can fix mistakes.

## Acceptance criteria
1. Given I open the host page and am not signed in, when it loads, then I see a sign-in prompt and no guest data.
2. Given I sign in with the host account, when the page loads, then I see totals (people Going, people Maybe, households that can't go) and a table of replies with name, answer, party size, note and time.
3. Given someone who is not the host signs in or calls the API directly, when they request replies, then they get nothing. Guest replies are never readable without the host account.
4. Given a duplicate or junk reply, when I tap Delete on it and confirm, then it is removed and totals update.
5. Given I want to set up food, when I add, rename, reorder or delete a category and set how many are needed, then the guest page shows the change on next load.
6. Given a guest's food signup, when I edit or delete it, then the guest page reflects it.
7. Given I tap Download, then I get a CSV of replies and a CSV of food signups.
8. Data is per year: the 2026 host page shows only 2026 data, and a future year starts empty.

## Edge cases
- Host signs out or session expires mid edit: the edit is not saved and the sign-in prompt returns.
- No replies yet: totals show 0 and the table shows "No replies yet."
- Phone screen: table scrolls sideways; totals stay on top.

## Out of scope
- Multiple host accounts or roles.
- Messaging guests from the host page.
- Guest list import or tracking who hasn't replied.
