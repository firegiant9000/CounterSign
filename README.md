# Countersign

A local-only Firefox extension that records your job applications, what you sent each company, and the answers you give again and again.

[![CI](https://github.com/firegiant9000/CounterSign/actions/workflows/ci.yml/badge.svg)](https://github.com/firegiant9000/CounterSign/actions/workflows/ci.yml)

> **Status:** v1.2.1: the redesigned interface, form filling, fill records and a daily reminder. It is not published to the Firefox add-on store; build it from source (see [Build and run](#build-and-run)). Firefox 140 or later only.

## The three claims

- **Local only.** All data stays on your machine. The extension makes no network requests.
- **Nothing reads or touches a page until you click.** It has no content scripts. It reads the current tab only after you click the toolbar button or press Alt+Shift+S by default, and it writes into a form only after you click Fill in the popup. The things that run without a click are the local automatic backup check and, if you turn it on, a daily reminder that reads only Countersign's own data.
- **It fills only when you click, and never submits.** Fill writes your saved details into empty fields and nothing else. Countersign never clicks a button, presses a key or submits a form, and it sends no data anywhere.

## How the claims are enforced

Each claim is checked by the gate (`npm run gate`), which CI also runs.

| Claim                                           | How it is enforced                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local only                                      | [`guard/build.test.ts`](guard/build.test.ts) scans every built `.js` and `.html` file for network APIs (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `WebTransport`, `RTCPeerConnection`), checks that no built page loads a remote `src` or `href`, and asserts the manifest has no host permissions. [`eslint.config.js`](eslint.config.js) bans the same APIs in source (`no-restricted-globals`, `no-restricted-properties`, `no-restricted-syntax`). The Content Security Policy in [`wxt.config.ts`](wxt.config.ts) sets `default-src 'self'; ... connect-src 'none'`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Nothing reads or touches a page until you click | [`guard/build.test.ts`](guard/build.test.ts) asserts the built manifest declares no content scripts and no web-accessible resources. The permissions are listed below, plus one optional permission. [`guard/build.test.ts`](guard/build.test.ts) checks that the optional permission is exactly `notifications`. The background event page runs only the local automatic backup check (on startup, install, a daily alarm and backup-counter changes) and, if reminders are on, the daily reminder check (on start, on install, when settings change and every 30 minutes). Neither reads a tab ([`entrypoints/background.ts`](entrypoints/background.ts)). When you click a reminder, it opens or focuses the dashboard. The fill script is injected only by [`shell/fill/inject.ts`](shell/fill/inject.ts). Outside tests, lint rules in [`eslint.config.js`](eslint.config.js) check that only that file and `entrypoints/fill.ts` write the script's name or its hook's name as a literal, only [`shell/fill/controller.ts`](shell/fill/controller.ts) imports the injector, only `shell/ui/Popup.tsx` imports the controller (type imports are free), and only `shell/ui/FillSection.tsx` reads the controller's `fill()` (checked by literal property name). A controller test ([`shell/fill/controller.test.ts`](shell/fill/controller.test.ts)) shows that scanning never applies. The Fill button's click handler is the only caller of `fill()` ([`shell/ui/fill-section-source.test.ts`](shell/ui/fill-section-source.test.ts)). The Greenhouse reader (`shell/capture/greenhouse.ts`) runs inside the same capture script, on the same click. A lint block in `eslint.config.js` lets it read the page and nothing else, and a fixture test (`shell/capture/greenhouse.test.ts`) shows a read leaves the page unchanged and dispatches no event. |
| It fills only when you click, and never submits | There is no code path that sends a request (see the first row), the manifest has no host access, and the CSP sets `form-action 'none'`, so a form on an extension page cannot post anywhere. The test asserts the exact CSP in the built manifest. For the fill script, a lint block in [`eslint.config.js`](eslint.config.js) covers `shell/fill/page/**` and `entrypoints/fill.ts`. It bans submit, requestSubmit, click, focus, blur, scrollIntoView and dispatchEvent, constructing events, console, storage, postMessage and cookie access, and the common ways of changing the page, such as creating, removing or moving elements, setting attributes, text, classes, styles or HTML, adding event listeners, resetting a form and `Object.assign`. That list is a denylist, so it is not a proof that no other change is possible. Only [`shell/fill/page/events.ts`](shell/fill/page/events.ts) may dispatch an event, and only a plain `input` or `change`. [`guard/build.test.ts`](guard/build.test.ts) scans the built `fill.js` for `submit`, `requestSubmit`, `click`, `KeyboardEvent`, `MouseEvent`, `PointerEvent` and `SubmitEvent`. A fixture test ([`shell/fill/page-apply.test.ts`](shell/fill/page-apply.test.ts)) fills a form and sees no submit, no new element and no new attribute.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Files are saved only through [`shell/files/download.ts`](shell/files/download.ts), which builds a local `blob:` URL. A lint rule in [`eslint.config.js`](eslint.config.js) rejects any other use of `downloads`, and [`guard/source-rules.test.ts`](guard/source-rules.test.ts) tests that rule.

![The applications list, showing synthetic demo data](docs/screenshots/applications.png)

The applications list: search, status filters, and each application's status, next-action date and who acts next.

## Screenshots

All screenshots show the synthetic demo data (Data → Load demo data) in the built extension.

![An application's detail page, showing synthetic demo data](docs/screenshots/application.png)

An application's detail page: the next-action date and who acts next, the resume and cover letter recorded as sent (file name and hash only), and what you told the company, checked against your canonical answers.

![The deadlines list, showing synthetic demo data](docs/screenshots/deadlines.png)

Deadlines: open tasks, next-action dates, interview rounds, follow-ups and quiet applications on one list, dated rows first, with overdue rows marked.

## What it does today

Stage 1 is the dashboard. Stage 2 adds saving a job from the page you are on, plus quiet, deadlines, contacts and copy tools. Stage 3 adds follow-ups, an interview pack, a story bank, a weekly review and targets. Everything is still your own data, stored locally.

- **Applications list** with search, filters, manual entry, and a next-action date and who acts next.
- **Save a job.** After you click the toolbar button (or press Alt+Shift+S by default; you can rebind it in about:addons), the popup reads the current tab once and offers the job for saving. Nothing is read before the click. Greenhouse job pages carry no structured data, so there it reads the title, location and description shown on the page.
- **Fill a form.** In the popup, Fill writes your saved details and answers into the empty fields it recognises with certainty, then lists what it did not fill and why. It never changes a field that already has a value, and it never submits. Custom dropdowns and file uploads are listed for you to do yourself. When the form is linked to an application, the answers it filled are recorded as what you told them, with the form's question, and you can tick the ones you pasted yourself and mark the application Applied.
- **Duplicate and repost facts.** When a job matches an application you already have, the popup says so ("already applied" or "possible match"). It also states the fact when you saved the same posting earlier, without judging it.
- **Automatic backup.** Countersign saves `Countersign/countersign-backup.json` to your downloads folder, and the dashboard shows how old the last backup is. The backup file holds all your data, including your details and contacts, as plain text, so keep your downloads folder out of cloud sync if that matters to you.
- **What I told them.** Per application, record the answers you gave. A warning appears when one differs from your canonical answer.
- **Quiet list** (`#/quiet`) of applications with no response for a set number of days (a setting). You can close several at once.
- **Fill log.** On an application, record the application site type and how filling went. The site type is set by a fill when empty; how filling went is still yours to enter.
- **Contacts** (`#/contacts`) with a log of reaching out, replies and referrals. The popup and the application page ask "anyone here?" and let you record that you checked and nobody was there.
- **Deadlines** (`#/deadlines`): open tasks, next-action dates and quiet applications on one list, dated rows first.
- **Daily reminder.** Off until you turn it on in Settings, which asks Firefox for the notification permission. Once a day, at or after the hour you pick, one notification counts what is due: follow-ups, next actions and tasks due today or overdue, and interviews today and tomorrow. It shows counts only, never names or dates, and nothing when nothing is due. Clicking it opens Deadlines.
- **My details** (`#/details`): 14 profile fields (name, first and last name, email, phone, address, links) and your canonical answers, each with a copy button. Copying uses a click only.
- **Application detail** with a status history. Entries can be backdated, and a mistaken status can be undone without deleting history.
- **Resume and cover-letter records.** You attach a file to record which one you sent. Countersign stores the file name and a SHA-256 hash, not the file.
- **Canonical answers** (for example work authorisation or salary range), each with its history of earlier values.
- **Export and restore.** Export saves all data and settings to a JSON file. Restore checks the file first and saves a pre-restore copy of your current data (if there is any) before replacing it. A file that fails validation leaves your data untouched.
- **Contact activity.** Each contact has a log of reaching out, replies and follow-ups. You can undo an entry (it is hidden, not deleted).
- **Follow-up dates.** Each contact has one follow-up date. Each contact takes at most two follow-ups per application: once two are logged for the linked application, a new date cannot be set (logging itself is never blocked). Follow-up dates and interview rounds also appear on the Deadlines list.
- **Interview pack.** On an application page, record interview rounds (kind, date, time, interviewers, notes) and a debrief for each. "Interview pack" opens a printable page (`#/pack/<id>`) with the posting, your statements and any unresolved mismatches.
- **Story bank** (`#/stories`): situation, task, action and result for each story, searchable by tag.
- **Weekly review** (`#/weekly`): this week's and last week's counts (outreach, conversations, applications, follow-ups) and your plan. Going over your application cap shows a note, not a limit.
- **Targets** (`#/targets`): flag companies you most want to work at, here or from Contacts.
- **Demo data.** A synthetic data set so you can try it without typing in your own.

## Moving from a spreadsheet

A local command turns two CSV exports of a job-tracker sheet into a Countersign export file. It makes no network requests and never overwrites a file.

```
npm run import-sheet -- --applications <csv> --history <csv> --out <folder> [--undated-on YYYY-MM-DD] [--dry-run]
```

1. Remove any demo data. Enter nothing real yet, including canonical answers: Restore replaces every store and the settings.
2. Download both sheet tabs ("Applications" and "Response History") as CSV into a folder outside the repository.
3. Run the command with `--dry-run` and read the report. Fix the sheet, or ask for a mapping change, until the report is acceptable. Rows with no date need `--undated-on <date>`.
4. Run it without `--dry-run`, then use Data → Restore on the file it wrote.
5. Check the application count against the sheet and spot-check about ten rows, including one employer-closed row and one unconfirmed row.
6. Export from Countersign straight away and keep the file somewhere safe.
7. Keep the sheet as a read-only archive. Countersign saves `Countersign/countersign-backup.json` in your downloads folder after every 25 changes or once a week, and the dashboard shows how old it is; export by hand before anything risky.

The report prints cell values from your sheet, so do not paste it into public issues or pull requests.

Sheet status values map to Countersign statuses like this (matching ignores case and extra spaces):

| Sheet value          | Countersign status                                                |
| -------------------- | ----------------------------------------------------------------- |
| Applied              | Applied                                                           |
| Rejected             | Rejected                                                          |
| Closed               | Position closed                                                   |
| Phone Screening      | Phone screen                                                      |
| Technical Assessment | Phone screen                                                      |
| Interviewing         | Interview                                                         |
| Not submitted        | Interested, with a note that the submission is not confirmed      |
| Awaiting response    | No change: keeps the previous status, and is listed in the report |
| Needs review         | No change: keeps the previous status, and is listed in the report |

Any other value is not imported and appears under "Skipped" in the report.

## What is next

After version 1, in this order. Polish comes first: the biggest chore today is typing the same information by hand, into application forms and into Countersign. The UI overhaul, form filling, fill records (see "Fill a form" above) and the daily reminder are done.

1. Recruiter-email status button: clicked while an email is open, it suggests a status change. No mailbox login, no filing of email threads.
2. Resume profiles: several resume variants. Canonical answers stay global.
3. Story bank: who heard which story.
4. Application windows on target companies.
5. A dated activity export.

None of these exists yet.

## What it will never do

The tool has failed if it does any of these:

- Submit or auto-apply anything, or type into a page without a click.
- Send any data anywhere, including telemetry and error reports.
- Require an account or a server.
- Write application answers with AI, score "fit", or label a posting as fake or a ghost job.
- Show rejection tallies, streaks or other numbers that punish you by default.
- Force a tutorial, or inject overlays into pages.

## Permissions

These are the permissions the built manifest declares. The build test ([`guard/build.test.ts`](guard/build.test.ts)) asserts exactly these six, plus one optional permission, `notifications`, which is requested only when you turn reminders on. There is no `tabs` permission and no host access.

| Permission                 | Why                                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `unlimitedStorage`         | Keeps the IndexedDB database from being evicted or capped by the browser.                                      |
| `storage`                  | Saves settings (such as your status labels) in `storage.local`.                                                |
| `downloads`                | Saves export files and the pre-restore copy to your Downloads folder.                                          |
| `activeTab`                | Reads the current tab only after you click the toolbar button or press Alt+Shift+S by default.                 |
| `scripting`                | Runs the capture script on that tab, and the fill script after you click Fill.                                 |
| `alarms`                   | Runs a daily check for a due backup and, if reminders are on, a check every 30 minutes for the daily reminder. |
| `notifications` (optional) | Shows your daily reminder, if you turn it on. Asked for only then.                                             |

Copy buttons use `navigator.clipboard.writeText` from a click ([`shell/clipboard.ts`](shell/clipboard.ts)), so no `clipboardWrite` permission is needed.

The popup's "Open dashboard" button finds an already open dashboard tab with `runtime.getContexts` where available, otherwise it opens a new tab. This needs no `tabs` permission ([`shell/open-dashboard.ts`](shell/open-dashboard.ts)). The manifest also declares `data_collection_permissions` as `none`.

## Build and run

You need Node 22.20.0 (see `.nvmrc`) and Firefox.

```sh
npm ci
npm run dev
```

`npm run dev` starts the extension in Firefox. The dev build has no CSP, so check changes in the built extension too.

`npm run gate` runs lint, typecheck, unit tests, the build, the build tests and `web-ext lint`. To load a build by hand, run `npm run build`, open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and select `.output/firefox-mv3/manifest.json`.

The extension runs on Firefox 140 or later (`strict_min_version`). To run it from source, see [CONTRIBUTING.md](CONTRIBUTING.md).

## More

- [Architecture](docs/ARCHITECTURE.md)
- [Releasing](docs/RELEASING.md)
- [Contributing](CONTRIBUTING.md)
- Licence: MIT. See [LICENSE](LICENSE).
