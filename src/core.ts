// The rules of RZero. Pure: no DOM, no storage, no clock.
// new state = update(state, event). The log is the truth.

// ---------- Types ----------

// What happened. One small record per kind.
export type Action =
  | { readonly kind: "Added"; readonly task: string; readonly text: string }
  | { readonly kind: "Edited"; readonly task: string; readonly text: string }
  | { readonly kind: "Marked"; readonly task: string }
  | { readonly kind: "Unmarked"; readonly task: string }
  | { readonly kind: "MadeCritical"; readonly task: string }
  | { readonly kind: "MadeGeneral"; readonly task: string }
  | { readonly kind: "Completed"; readonly task: string }
  | { readonly kind: "WorkedOn"; readonly task: string }
  | { readonly kind: "Undone"; readonly task: string }
  | { readonly kind: "Retired"; readonly task: string }
  | { readonly kind: "Restored"; readonly task: string };

// One line of the log: who/when/which day, plus the action.
export type Event = {
  readonly id: string; // unique, random
  readonly n: number; // the counter: highest n this device had seen, plus 1. Gives the order.
  readonly seq: number; // this device's own count: 1, 2, 3, no gaps
  readonly parent: string | null; // the event on the same task that this one follows; null for the first
  readonly t: string; // UTC ISO time. A record only; no rule reads it.
  readonly day: string; // local date YYYY-MM-DD when it happened
  readonly device: string;
  readonly action: Action;
};

export type Settings = { readonly retireAfterDays: number };
export const defaultSettings: Settings = { retireAfterDays: 14 };

// How a task was closed. Undefined means still open.
type Close = "done" | "worked" | "retired";

// What we know about one task after folding the log.
export type Task = {
  readonly id: string;
  readonly text: string;
  readonly critical: boolean;
  readonly close?: Close;
  readonly closeDay: string; // day of the close
  readonly markDay?: string; // day of the latest Marked; none if unmarked
  readonly anchorDay: string; // day of the last Added/Restored/MadeGeneral/Undone
  readonly seq: number; // list position: bigger = lower in the list
};

export type State = { readonly tasks: ReadonlyMap<string, Task>; readonly seq: number };
export const emptyState: State = { tasks: new Map(), seq: 0 };

// What the screen shows for one day.
export type Row = {
  readonly task: string;
  readonly text: string;
  readonly tag: string | null; // from a leading "[Tag]" or "Tag:" in the task text
  readonly status: "open" | "done" | "worked";
  readonly marked: boolean;
};

// A retired task, with the day it was retired.
export type RetiredRow = Row & { readonly retiredOn: string };

export type DayView = {
  readonly day: string;
  readonly critical: readonly Row[];
  readonly general: readonly Row[];
  readonly retired: readonly RetiredRow[];
};

// ---------- update ----------

// Replace one task with a changed copy. Unknown task: nothing happens.
function change(state: State, id: string, patch: Partial<Task>): State {
  const old = state.tasks.get(id);
  if (old === undefined) return state;
  return { tasks: new Map(state.tasks).set(id, { ...old, ...patch }), seq: state.seq };
}

// Put a task at the bottom of the list (new or restored).
function toBottom(state: State, id: string, patch: Partial<Task>): State {
  const seq = state.seq + 1;
  const moved = change(state, id, { ...patch, seq });
  return { tasks: moved.tasks, seq };
}

export function update(state: State, event: Event): State {
  const a = event.action;
  const day = event.day;
  switch (a.kind) {
    case "Added": {
      const seq = state.seq + 1;
      const task: Task = {
        id: a.task, text: a.text, critical: false,
        closeDay: "", anchorDay: day, seq,
      };
      return { tasks: new Map(state.tasks).set(a.task, task), seq };
    }
    case "Edited":
      return change(state, a.task, { text: a.text });
    case "Marked":
      return change(state, a.task, { markDay: day });
    case "Unmarked":
      return change(state, a.task, { markDay: undefined });
    case "MadeCritical":
      return change(state, a.task, { critical: true });
    case "MadeGeneral":
      return change(state, a.task, { critical: false, anchorDay: day });
    case "Completed":
      return change(state, a.task, { close: "done", closeDay: day });
    case "WorkedOn":
      return change(state, a.task, { close: "worked", closeDay: day });
    case "Undone":
      return change(state, a.task, { close: undefined, closeDay: "", anchorDay: day });
    case "Retired":
      return change(state, a.task, { close: "retired", closeDay: day });
    case "Restored":
      return toBottom(state, a.task, { close: undefined, closeDay: "", anchorDay: day });
    default: {
      const unreachable: never = a;
      return unreachable;
    }
  }
}

// ---------- merge ----------

function compareEvents(a: Event, b: Event): number {
  if (a.n !== b.n) return a.n < b.n ? -1 : 1;
  if (a.device !== b.device) return a.device < b.device ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

// Union by id, sorted by (n, device, id). The clock is never used for order.
export function merge(a: readonly Event[], b: readonly Event[]): readonly Event[] {
  const byId = new Map<string, Event>();
  for (const e of [...a, ...b]) byId.set(e.id, e);
  return [...byId.values()].sort(compareEvents);
}

export type Stamp = { readonly n: number; readonly seq: number; readonly parent: string | null };

// The numbers for the next event this device writes about `task`.
export function stamp(log: readonly Event[], device: string, task: string): Stamp {
  const events = merge(log, []);
  const n = events.reduce((m, e) => Math.max(m, e.n), 0) + 1;
  const seq = events.reduce((m, e) => (e.device === device ? Math.max(m, e.seq) : m), 0) + 1;
  const same = events.filter((e) => e.action.task === task);
  return { n, seq, parent: same[same.length - 1]?.id ?? null };
}

// ---------- days ----------

const msPerDay = 86_400_000;

function dayToMs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dayToMs(to) - dayToMs(from)) / msPerDay);
}

export function addDays(day: string, n: number): string {
  return new Date(dayToMs(day) + n * msPerDay).toISOString().slice(0, 10);
}

// ---------- tags ----------

// "[Xmas] buy gifts" or "Xmas: buy gifts" -> tag "Xmas", text "buy gifts". Else tag null.
export function parseTag(full: string): { readonly tag: string | null; readonly text: string } {
  const trimmed = full.trim();
  const bracket = /^\[([^\]]+)\]\s*(.*)$/s.exec(trimmed);
  if (bracket !== null) return { tag: (bracket[1] ?? "").trim(), text: bracket[2] ?? "" };
  const colon = /^(\S+):\s+(.*)$/s.exec(trimmed);
  if (colon !== null) return { tag: colon[1] ?? "", text: colon[2] ?? "" };
  return { tag: null, text: trimmed };
}

// ---------- dayView ----------

type Closing = { readonly close?: Close; readonly closeDay: string };

// Is this task closed on `day`? Closed by hand, or retired by age (never for critical).
function closing(task: Task, day: string, settings: Settings): Closing {
  if (task.close !== undefined) return task;
  const old = daysBetween(task.anchorDay, day) > settings.retireAfterDays;
  if (old && !task.critical) return { close: "retired", closeDay: day };
  return { closeDay: "" };
}

function toRow(task: Task, status: Row["status"], day: string): Row {
  const { tag, text } = parseTag(task.text);
  return { task: task.id, text, tag, status, marked: task.markDay === day };
}

// A row for the day list, or nothing if the task is not shown that day.
function dayRow(task: Task, day: string, settings: Settings): Row | undefined {
  const c = closing(task, day, settings);
  if (c.close === undefined) return toRow(task, "open", day);
  if (c.close === "retired") return undefined;
  if (c.closeDay !== day) return undefined; // closed on an earlier day: gone
  return toRow(task, c.close, day);
}

// The day a retired task was retired: by hand, or by age (the day after the limit).
function retiredOn(task: Task, settings: Settings): string {
  if (task.close === "retired") return task.closeDay;
  return addDays(task.anchorDay, settings.retireAfterDays + 1);
}

type Ranked = { readonly row: RetiredRow; readonly seq: number };

// Newest retired first; on the same day, the later task first.
function newestFirst(a: Ranked, b: Ranked): number {
  if (a.row.retiredOn !== b.row.retiredOn) return a.row.retiredOn < b.row.retiredOn ? 1 : -1;
  return b.seq - a.seq;
}

export function dayView(log: readonly Event[], day: string, settings: Settings): DayView {
  const events = merge(log, []).filter((e) => e.day <= day);
  const state = events.reduce(update, emptyState);
  const all = [...state.tasks.values()].sort((a, b) => a.seq - b.seq);

  const critical: Row[] = [];
  const general: Row[] = [];
  const retired: Ranked[] = [];
  for (const task of all) {
    const row = dayRow(task, day, settings);
    if (row !== undefined) (task.critical ? critical : general).push(row);
    else if (closing(task, day, settings).close === "retired") {
      retired.push({ row: { ...toRow(task, "open", day), retiredOn: retiredOn(task, settings) }, seq: task.seq });
    }
  }
  return { day, critical, general, retired: retired.sort(newestFirst).map((r) => r.row) };
}
