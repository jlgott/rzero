# rzero — rules for every agent

A to-do app for the RZero method in `METHOD.md` (the user's spec: implement exactly that, nothing more). A static web app: works offline, keeps its log in the browser, export/import buttons. Used on an iPhone (Safari, added to the Home Screen), a home PC and a work PC, all in the browser. No server sees the data.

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
- Later, maybe: an encrypted relay. The app must not need to change for it.

## Language and layout (decided)

All TypeScript, strict mode, no framework, no runtime dependencies. The only WASM will be the Needle agent engine (step 2, later). Browsers load plain ES modules: `tsc` compiles `src/*.ts` to `docs/js/*.js`, no bundler.

- `src/core.ts` — PURE rules: types (`Event`, `Action` union, `Settings`, `DayView`), `merge`, `dayView(log, day, settings)`. No DOM, no storage, no clock.
- `src/store.ts` — IndexedDB: append one event, load all, ask `navigator.storage.persist()`.
- `src/files.ts` — export the log as `.jsonl`, import a file (merge by `id`).
- `src/view.ts` — turn a `DayView` into DOM; buttons call back with an `Action`. All styling is CSS; no rules live here.
- `src/main.ts` — wiring only: load log, render, on action -> make event (id, t, day, device) -> append -> re-render.
- `web/index.html`, `web/style.css` — hand-written, copied to `docs/` by the build.
- `test/core.test.ts`, `test/files.test.ts` — a few `node --test` checks on `core.ts` and `files.ts`.
- `Dockerfile`, `build.ps1` — the only way to build (TypeScript, tests) inside Docker; `docs/` is the GitHub Pages output and is committed.

The UI side changes often (style, layout); the rules side rarely. Style work never touches `core.ts`.

## Write it simple

- Hyper simple. Readable beats clever. Short files, one job each, everything typed.
- Elm style in TypeScript: `readonly` everywhere, unions with a `kind` field, one exhaustive `switch` per union (a `never` check in `default`), no classes, no `any`, no mutation of state.
- No frameworks, no dependencies without asking.

## Other rules

- Fully offline after the first load. No network, no telemetry, no analytics.
- Build and any downloads only inside Docker. Nothing installed on Windows.
- Agents never open browsers or windows, and never send keystrokes. The user tests.
- One change per commit. Commits use the neutral identity `rzero-dev <rzero-dev@localhost>`, `TZ=UTC`, no `Claude-Session` line. No personal info anywhere: this repo may go public.
