# rzero — rules for every agent

A to-do app for the RZero method in `METHOD.md` (the user's spec: implement exactly that, nothing more). A static web app: works offline, keeps its log in the browser, export/import buttons. Used on an iPhone (Safari, added to the Home Screen), a home PC and a work PC, all in the browser. The data stays on the devices and, if sync is set up, in the user's own private GitHub repo.

## The one architecture rule: state + action -> new state (Elm style)

```
update(state, action) -> new_state
```

- `State`, `Action` are plain, immutable, typed data. Actions are a closed set of small typed records.
- `update` is PURE: no IO, no clocks, no randomness, no globals. "Now" and "today" come in as data.
- The **log is the truth**: an append-only list of events. The state is a fold of `update` over the log. Day lists, rollover and retirement are pure functions of (log, today, settings). Nothing is ever deleted.
- All IO (browser storage, file export/import, clock, ids) lives in edges. `main` only wires.

Don't break this rule unless there is a written reason here why it cannot work.

## Events (draft, v1)

Every line of the log is one event: `{"id", "n", "seq", "parent", "t", "day", "device", "action", ...fields}`. `id` is unique (random), `n` is the counter (highest `n` this device had seen, plus 1; it gives the order), `seq` is this device's own count (1, 2, 3, no gaps), `parent` is the id of the previous event on the same task (null for the first), `t` is UTC ISO time (a record only), `day` is the user's local date `YYYY-MM-DD` when it happened (so the core never does time-zone math), `device` is a short random name per browser, made once and kept in localStorage.

- `Added {task, text}` — new task at the bottom of the general list. A leading `[Tag]` or `Tag:` in `text` makes it part of a project.
- `Edited {task, text}` — fix the wording.
- `Marked {task}` / `Unmarked {task}` — low-resistance marks; they only count on the day they were made.
- `MadeCritical {task}` / `MadeGeneral {task}` — critical stays until the user moves it back.
- `Completed {task}` — done; stays in that day's record, never carried forward.
- `WorkedOn {task}` — partial progress (the editor word is "again"): the original is marked off (kept in the day's record as worked on, never carried forward). The rewrite is simply a new `Added` with the remaining work, at the bottom. No link between them.
- `Undone {task}` — a crossed-off (done or worked) task is open again, in its old place.
- `Retired {task}` / `Restored {task}` — manual soft delete and restore (restored goes to the bottom).

Projects: a project is a tag. A task whose text starts with `[Xmas]` or `Xmas: ` carries the tag `Xmas`; `core.ts` parses it from the text (`Row.tag`), and the tag is not stored apart. A tagged task is just a task: same order, same lifecycle. There are no subtasks.

Derived, never stored: the day's list (critical on top, then general in order), rollover (what is active at the start of a day), automatic retirement (a non-critical task with no `Added`/`Restored`/`MadeGeneral`/`Undone` for `retire_after_days`, default 14), cleared marks.

## Sync

- Each device writes only its own events. Merging = union by `id`, then sort by (`n`, `device`, `id`). No conflicts by construction. `t` is a record only; the clock is never used for order.
- v1: export downloads the log as `.jsonl`; import merges a file in. That is the manual sync and the backup.
- v2: sync through a private GitHub data repo, with `fetch` only. GitHub is a dumb file store that only gets new files.
- Layout: `log/<device>/<from>-<to>.jsonl`, e.g. `log/dev-3fa2/000041-000043.jsonl`: that device's events with `seq` from..to, 6 digits each, content = the `.jsonl` export format.
- Files are written once and never changed or deleted. A device writes only in its own folder. No conflict rules, no merge logic: pulled events go through `merge`.
- Pull = every file in the repo that holds a `seq` this log lacks (any device, our own too). Push = our events above the highest `to` in our own folder, as one new file.
- A browser whose saved log holds no event of its device name is a new device and gets a new name (else `seq` would restart at 1 and collide with files already in the repo).
- The repo's file list is the only record of what was pushed. No local "sent" counter.
- Files are plain text. Encryption could be added later, inside `github.ts` only.

## Language and layout (decided)

All TypeScript, strict mode, no framework, no runtime dependencies. The only WASM will be the Needle agent engine (step 2, later). Browsers load plain ES modules: `tsc` compiles `src/*.ts` to `docs/js/*.js`, no bundler.

- `src/core.ts` — PURE rules: types (`Event`, `Action` union, `Settings`, `DayView`), `merge`, `dayView(log, day, settings)`. No DOM, no storage, no clock.
- `src/store.ts` — IndexedDB: append one event, load all, ask `navigator.storage.persist()`.
- `src/files.ts` — export the log as `.jsonl`, import a file (merge by `id`).
- `src/sync.ts` — PURE: file names (`fileName`, `parseName`), `toPull` (paths holding a `seq` we lack), `toPush` (own events not yet in the repo).
- `src/github.ts` — the only network edge: list, get and put files in the data repo with `fetch`; pairing code and token in localStorage.
- `src/view.ts` — turn a `DayView` into DOM; buttons call back with an `Action`. All styling is CSS; no rules live here.
- `src/main.ts` — wiring only: load log, render, on action -> make event (id, t, day, device) -> append -> re-render.
- `web/index.html`, `web/style.css` — hand-written, copied to `docs/` by the build.
- `test/core.test.ts`, `test/files.test.ts`, `test/sync.test.ts` — a few `node --test` checks on `core.ts`, `files.ts` and `sync.ts`.
- `e2e/` — headless-browser tests (Playwright in Docker, WebKit phone size + Chromium PC size): two devices sync through a stand-in for GitHub; `e2e/run.ps1` runs them and saves screenshots to `e2e/shots/` (not committed).
- `Dockerfile`, `build.ps1` — the only way to build (TypeScript, tests) inside Docker; `docs/` is the GitHub Pages output and is committed.

The UI side changes often (style, layout); the rules side rarely. Style work never touches `core.ts`.

## Write it simple

- Hyper simple. Readable beats clever. Short files, one job each, everything typed.
- Elm style in TypeScript: `readonly` everywhere, unions with a `kind` field, one exhaustive `switch` per union (a `never` check in `default`), no classes, no `any`, no mutation of state.
- No frameworks, no dependencies without asking.

## Other rules

- Works fully offline after the first load. The only network use is sync with the user's data repo. No telemetry, no analytics.
- Build and any downloads only inside Docker. Nothing installed on Windows.
- Agents never open browsers or windows on this PC, and never send keystrokes. The one exception: the headless browser tests in `e2e/`, which run only inside Docker. The user tests on the real devices.
- This repo never holds a real data repo name, a token, or real events: not in code, tests, docs or commit messages. Tests use `owner/name` and `test-token`.
- One change per commit. Commits use the neutral identity `rzero-dev <rzero-dev@localhost>`, `TZ=UTC`, no `Claude-Session` line. No personal info anywhere: this repo may go public.
