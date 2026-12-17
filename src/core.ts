// The rules of RZero. Pure: no DOM, no storage, no clock.
// new state = update(state, event). The log is the truth.

// ---------- Types ----------

// What happened. One small record per kind.
export type Action =
  | { readonly kind: "Added"; readonly task: string; readonly text: string; readonly parent?: string }
  | { readonly kind: "Edited"; readonly task: string; readonly text: string }
  | { readonly kind: "Marked"; readonly task: string }
  | { readonly kind: "Unmarked"; readonly task: string }
  | { readonly kind: "MadeCritical"; readonly task: string }
  | { readonly kind: "MadeGeneral"; readonly task: string }
  | { readonly kind: "Completed"; readonly task: string }
  | { readonly kind: "WorkedOn"; readonly task: string }
  | { readonly kind: "Retired"; readonly task: string }
  | { readonly kind: "Restored"; readonly task: string };

// One line of the log: who/when/which day, plus the action.
export type Event = {
  readonly id: string; // unique, random
  readonly t: string; // UTC ISO time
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
  readonly parent?: string; // set for a subtask
  readonly critical: boolean;
  readonly close?: Close;
  readonly closeDay: string; // day of the close
  readonly markDay?: string; // day of the latest Marked; none if unmarked
  readonly anchorDay: string; // day of the last Added/Restored
  readonly seq: number; // list position: bigger = lower in the list
};

export type State = { readonly tasks: ReadonlyMap<string, Task>; readonly seq: number };
export const emptyState: State = { tasks: new Map(), seq: 0 };

// What the screen shows for one day.
export type Row = {
  readonly task: string;
  readonly text: string;
  readonly depth: 0 | 1; // 1 = subtask
  readonly status: "open" | "done" | "worked";
  readonly marked: boolean;
};

export type DayView = {
  readonly day: string;
  readonly critical: readonly Row[];
  readonly general: readonly Row[];
  readonly retired: readonly Row[];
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
        id: a.task, text: a.text, parent: a.parent, critical: false,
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
      return change(state, a.task, { critical: false });
    case "Completed":
      return change(state, a.task, { close: "done", closeDay: day });
    case "WorkedOn":
      return change(state, a.task, { close: "worked", closeDay: day });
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
  if (a.t !== b.t) return a.t < b.t ? -1 : 1;
  if (a.device !== b.device) return a.device < b.device ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

// Union by id, sorted by (t, device, id).
export function merge(a: readonly Event[], b: readonly Event[]): readonly Event[] {
  const byId = new Map<string, Event>();
  for (const e of [...a, ...b]) byId.set(e.id, e);
  return [...byId.values()].sort(compareEvents);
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

// ---------- dayView ----------

type Closing = { readonly close?: Close; readonly closeDay: string };

// Is this task closed on `day`? A subtask follows its parent unless it was closed itself.
function closing(state: State, task: Task, day: string, settings: Settings): Closing {
  if (task.close !== undefined) return task;
  const parent = task.parent === undefined ? undefined : state.tasks.get(task.parent);
  if (parent !== undefined) return closing(state, parent, day, settings);
  const old = daysBetween(task.anchorDay, day) > settings.retireAfterDays;
  if (old && !task.critical) return { close: "retired", closeDay: day };
  return { closeDay: "" };
}

function isCritical(state: State, task: Task): boolean {
  const parent = task.parent === undefined ? undefined : state.tasks.get(task.parent);
  return parent === undefined ? task.critical : isCritical(state, parent);
}

function toRow(task: Task, status: Row["status"], day: string, depth: 0 | 1): Row {
  return { task: task.id, text: task.text, depth, status, marked: task.markDay === day };
}

// A row for the day list, or nothing if the task is not shown that day.
function dayRow(state: State, task: Task, day: string, settings: Settings, depth: 0 | 1): Row | undefined {
  const c = closing(state, task, day, settings);
  if (c.close === undefined) return toRow(task, "open", day, depth);
  if (c.close === "retired") return undefined;
  if (c.closeDay !== day) return undefined; // closed on an earlier day: gone
  return toRow(task, c.close, day, depth);
}

function bySeq(a: Task, b: Task): number {
  return a.seq - b.seq;
}

export function dayView(log: readonly Event[], day: string, settings: Settings): DayView {
  const events = merge(log, []).filter((e) => e.day <= day);
  const state = events.reduce(update, emptyState);
  const all = [...state.tasks.values()].sort(bySeq);
  const roots = all.filter((t) => t.parent === undefined || !state.tasks.has(t.parent));

  const critical: Row[] = [];
  const general: Row[] = [];
  for (const root of roots) {
    const rootRow = dayRow(state, root, day, settings, 0);
    if (rootRow === undefined) continue;
    const rows = [rootRow];
    for (const child of all.filter((t) => t.parent === root.id)) {
      const childRow = dayRow(state, child, day, settings, 1);
      if (childRow !== undefined) rows.push(childRow);
    }
    (isCritical(state, root) ? critical : general).push(...rows);
  }

  // Retired: closed by hand, or too old. Roots that retired by age; any task retired by hand.
  const retired: Row[] = [];
  for (const task of all) {
    const own = task.close === "retired";
    const aged = task.parent === undefined && closing(state, task, day, settings).close === "retired";
    if (own || aged) retired.push(toRow(task, "open", day, task.parent === undefined ? 0 : 1));
  }

  return { day, critical, general, retired };
}
