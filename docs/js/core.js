// The rules of RZero. Pure: no DOM, no storage, no clock.
// new state = update(state, event). The log is the truth.
export const defaultSettings = { retireAfterDays: 14 };
export const emptyState = { tasks: new Map(), seq: 0 };
// ---------- update ----------
// Replace one task with a changed copy. Unknown task: nothing happens.
function change(state, id, patch) {
    const old = state.tasks.get(id);
    if (old === undefined)
        return state;
    return { tasks: new Map(state.tasks).set(id, { ...old, ...patch }), seq: state.seq };
}
// Put a task at the bottom of the list (new or restored).
function toBottom(state, id, patch) {
    const seq = state.seq + 1;
    const moved = change(state, id, { ...patch, seq });
    return { tasks: moved.tasks, seq };
}
export function update(state, event) {
    const a = event.action;
    const day = event.day;
    switch (a.kind) {
        case "Added": {
            const seq = state.seq + 1;
            const task = {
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
            const unreachable = a;
            return unreachable;
        }
    }
}
// ---------- merge ----------
function compareEvents(a, b) {
    if (a.n !== b.n)
        return a.n < b.n ? -1 : 1;
    if (a.device !== b.device)
        return a.device < b.device ? -1 : 1;
    if (a.id !== b.id)
        return a.id < b.id ? -1 : 1;
    return 0;
}
// Union by id, sorted by (n, device, id). The clock is never used for order.
export function merge(a, b) {
    const byId = new Map();
    for (const e of [...a, ...b])
        byId.set(e.id, e);
    return [...byId.values()].sort(compareEvents);
}
// The numbers for the next event this device writes about `task`.
export function stamp(log, device, task) {
    const events = merge(log, []);
    const n = events.reduce((m, e) => Math.max(m, e.n), 0) + 1;
    const seq = events.reduce((m, e) => (e.device === device ? Math.max(m, e.seq) : m), 0) + 1;
    const same = events.filter((e) => e.action.task === task);
    return { n, seq, parent: same[same.length - 1]?.id ?? null };
}
// ---------- days ----------
const msPerDay = 86_400_000;
function dayToMs(day) {
    return Date.parse(`${day}T00:00:00Z`);
}
export function daysBetween(from, to) {
    return Math.round((dayToMs(to) - dayToMs(from)) / msPerDay);
}
export function addDays(day, n) {
    return new Date(dayToMs(day) + n * msPerDay).toISOString().slice(0, 10);
}
// ---------- tags ----------
// "[Xmas] buy gifts" or "Xmas: buy gifts" -> tag "Xmas", text "buy gifts". Else tag null.
export function parseTag(full) {
    const trimmed = full.trim();
    const bracket = /^\[([^\]]+)\]\s*(.*)$/s.exec(trimmed);
    if (bracket !== null)
        return { tag: (bracket[1] ?? "").trim(), text: bracket[2] ?? "" };
    const colon = /^(\S+):\s+(.*)$/s.exec(trimmed);
    if (colon !== null)
        return { tag: colon[1] ?? "", text: colon[2] ?? "" };
    return { tag: null, text: trimmed };
}
// Is this task closed on `day`? Closed by hand, or retired by age (never for critical).
function closing(task, day, settings) {
    if (task.close !== undefined)
        return task;
    const old = daysBetween(task.anchorDay, day) > settings.retireAfterDays;
    if (old && !task.critical)
        return { close: "retired", closeDay: day };
    return { closeDay: "" };
}
function toRow(task, status, day) {
    const { tag, text } = parseTag(task.text);
    return { task: task.id, text, tag, status, marked: task.markDay === day };
}
// A row for the day list, or nothing if the task is not shown that day.
function dayRow(task, day, settings) {
    const c = closing(task, day, settings);
    if (c.close === undefined)
        return toRow(task, "open", day);
    if (c.close === "retired")
        return undefined;
    if (c.closeDay !== day)
        return undefined; // closed on an earlier day: gone
    return toRow(task, c.close, day);
}
// The day a retired task was retired: by hand, or by age (the day after the limit).
function retiredOn(task, settings) {
    if (task.close === "retired")
        return task.closeDay;
    return addDays(task.anchorDay, settings.retireAfterDays + 1);
}
// Newest retired first; on the same day, the later task first.
function newestFirst(a, b) {
    if (a.row.retiredOn !== b.row.retiredOn)
        return a.row.retiredOn < b.row.retiredOn ? 1 : -1;
    return b.seq - a.seq;
}
export function dayView(log, day, settings) {
    const events = merge(log, []).filter((e) => e.day <= day);
    const state = events.reduce(update, emptyState);
    const all = [...state.tasks.values()].sort((a, b) => a.seq - b.seq);
    const critical = [];
    const general = [];
    const retired = [];
    for (const task of all) {
        const row = dayRow(task, day, settings);
        if (row !== undefined)
            (task.critical ? critical : general).push(row);
        else if (closing(task, day, settings).close === "retired") {
            retired.push({ row: { ...toRow(task, "open", day), retiredOn: retiredOn(task, settings) }, seq: task.seq });
        }
    }
    return { day, critical, general, retired: retired.sort(newestFirst).map((r) => r.row) };
}
