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

Every line of the log is one event: `{"id", "t", "device", "action", ...fields}`. `id` is unique (random), `t` is UTC ISO time, `device` is a short name per browser.

- `Added {task, text, parent?}` — new task at the bottom of the general list (`parent` = a project's subtask).
- `Edited {task, text}` — fix the wording.
- `Marked {task}` / `Unmarked {task}` — low-resistance marks; they only count on the day they were made.
- `MadeCritical {task}` / `MadeGeneral {task}` — critical stays until the user moves it back.
- `Completed {task}` — done; stays in that day's record, never carried forward.
- `WorkedOn {task}` — partial progress: the original is marked off (kept in the day's record as worked on, never carried forward). The rewrite is simply a new `Added` with the remaining work, at the bottom. No link between them.
- `Retired {task}` / `Restored {task}` — manual soft delete and restore (restored goes to the bottom).

Derived, never stored: the day's list (critical on top, then general in order), rollover (what is active at the start of a day), automatic retirement (a non-critical task with no `Added`/`Restored` for `retire_after_days`, default 14), cleared marks.

## Sync

- Each device writes only its own events. Merging = union by `id`, then sort by (`t`, `device`, `id`). No conflicts by construction.
- v1: export downloads the log as `.jsonl`; import merges a file in. That is the manual sync and the backup.
- Later, maybe: an encrypted relay. The app must not need to change for it.

## Write it simple

- Hyper simple. Readable beats clever. Short files, one job each, everything typed.
- No frameworks beyond the chosen language, no dependencies without asking.

## Other rules

- Fully offline after the first load. No network, no telemetry, no analytics.
- Build and any downloads only inside Docker. Nothing installed on Windows.
- Agents never open browsers or windows, and never send keystrokes. The user tests.
- One change per commit. Commits use the neutral identity `rzero-dev <rzero-dev@localhost>`, `TZ=UTC`, no `Claude-Session` line. No personal info anywhere: this repo may go public.

## Open decision

- Language: Elm (recommended) or TypeScript written Elm-style. Nothing is built until the user picks.
