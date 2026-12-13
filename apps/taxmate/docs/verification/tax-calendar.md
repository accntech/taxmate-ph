# Yearly BIR tax calendars

Home reads one JSON file per year from the [calendar data release](https://github.com/accntech/taxmate-ph/releases/tag/tax-calendar-data).
Keep the tag `tax-calendar-data` and name each file `calendar-YYYY.json`. For example, attach
`calendar-2028.json` to that release when the 2028 schedule is ready. Leave older files in place.
The app updater and download page use GitHub's latest release, so keep the data release out of that slot.

## 2027 schedule

[The 2027 builder](../../scripts/build-calendar-2027.ts) calculates selected recurring deadlines
from BIR rules and includes the nationwide dates in [Proclamation 1427](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/7/102791).
The JSON includes the source links and the review date. The BIR reminder feed had no 2027 dates
on December 13, 2026. No locality-specific holidays or unannounced Eid dates were assumed.

From `apps/taxmate`, run `bun scripts/build-calendar-2027.ts` to write `output/calendar-2027.json`.
Keep each entry on its original date, even on a weekend or holiday. Home displays the next-working-day
reminder below the calendar grid. For a holiday update, edit the holiday list and review date in the
builder, rebuild, and run the tests below before publishing a replacement.
When the BIR releases a full schedule, use that schedule and update the source note and tests.
Keep the filename unchanged so TaxMate refreshes existing offline copies.

## File format

Use [calendar-2026.json](https://github.com/accntech/taxmate-ph/releases/download/tax-calendar-data/calendar-2026.json)
as the structural reference. Check each year's dates and descriptions against the published source.
Changing the year in an earlier calendar can produce incorrect deadlines.

- `year` is the four-digit year as a number.
- `days` contains objects with a `date` and a nonempty `deadlines` array. Repeated dates are combined in file order.
- Each deadline has an `action` from [the supported actions](../../src/lib/tax-calendar/index.ts),
  an array of distinct strings in `formNumbers` (possibly empty), and a nonempty `description`.
- `holidays` contains objects with a `date`, a `name`, a boolean `isSpecialWorkingDay`, and an optional `category` as shown in 2027.
- The optional `sourceNote` documents provenance in the JSON. Home uses the same subtitle for every year.
- Dates use `YYYY-MM-DD` and belong to the file's year. Descriptions can refer to earlier tax periods.

From `apps/taxmate`, validate a local file with the same parser as the app. Adjust the year and path as needed.

```sh
bun -e 'import { parseCalendar } from "./src/lib/tax-calendar/index.ts";
const result = parseCalendar(await Bun.file("calendar-2027.json").text(), 2027);
console.log(result.deadlines.size, "dates", [...result.deadlines.values()].flat().length, "deadlines", result.holidays.size, "holidays");'
```

## Verification

Home lists uploaded, nonempty calendar files under **Filters → Calendar year**. Years saved on
this device remain selectable when GitHub is unreachable. Month navigation stops at a year boundary
if the adjacent calendar is unavailable. Open Home again after publishing a new year to refresh the list.

The calendar follows Manila time unless the URL selects a date. Open the year on Home while online
to cache it. Each visit to a year checks for updates and displays its saved data while waiting.
A missing or invalid release cannot replace a saved year. Taxpayer checklist reminders are independent.

Run `bun run test:run src/tests/lib/tax-calendar` and `bun run test:browser tests/browser/home-tax-calendar.spec.ts`.
Set `TAXMATE_CALENDAR_2026` to a local path to the original 2026 release file to include the migration checksum check.
Browser tests cover the generated 2027 schedule and use synthetic data for year-selection scenarios.
