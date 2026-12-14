# Scheduled tasks

The project had one scheduled task. It was a one-time check, it already ran, and it is now disabled. It does not need to be recreated.

## Check halolidays.com HTTPS cert
- **Type:** one-time reminder that woke the "Host the invite on halolidays.com" thread.
- **Schedule:** once, Dec 9, 2026 at 12:19 PM Pacific (20:19 UTC). Fired at 12:19 PM; status succeeded. Ended because it was a one-time run.
- **Connectors:** none attached to the task. It relied on the thread's Claude in Chrome connection to the Mac.
- **Prompt (word for word):**

```
Check github.com/nickg819/halolidays/settings/pages in Mac Chrome (tab 234126458, browser 854a790b...). If cert issued, tick Enforce HTTPS, verify https://halolidays.com, report. If not, recheck in 30 min (max 2 more tries).
```
