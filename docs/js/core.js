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
            const unreachable = a;
            return unreachable;
        }
    }
}
// ---------- merge ----------
function compareEvents(a, b) {
    if (a.t !== b.t)
        return a.t < b.t ? -1 : 1;
    if (a.device !== b.device)
        return a.device < b.device ? -1 : 1;
    if (a.id !== b.id)
        return a.id < b.id ? -1 : 1;
    return 0;
}
// Union by id, sorted by (t, device, id).
export function merge(a, b) {
    const byId = new Map();
    for (const e of [...a, ...b])
        byId.set(e.id, e);
    return [...byId.values()].sort(compareEvents);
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
// Is this task closed on `day`? A subtask follows its parent unless it was closed itself.
function closing(state, task, day, settings) {
    if (task.close !== undefined)
        return task;
    const parent = task.parent === undefined ? undefined : state.tasks.get(task.parent);
    if (parent !== undefined)
        return closing(state, parent, day, settings);
    const old = daysBetween(task.anchorDay, day) > settings.retireAfterDays;
    if (old && !task.critical)
        return { close: "retired", closeDay: day };
    return { closeDay: "" };
}
function isCritical(state, task) {
    const parent = task.parent === undefined ? undefined : state.tasks.get(task.parent);
    return parent === undefined ? task.critical : isCritical(state, parent);
}
function toRow(task, status, day, depth) {
    return { task: task.id, text: task.text, depth, status, marked: task.markDay === day };
}
// A row for the day list, or nothing if the task is not shown that day.
function dayRow(state, task, day, settings, depth) {
    const c = closing(state, task, day, settings);
    if (c.close === undefined)
        return toRow(task, "open", day, depth);
    if (c.close === "retired")
        return undefined;
    if (c.closeDay !== day)
        return undefined; // closed on an earlier day: gone
    return toRow(task, c.close, day, depth);
}
function bySeq(a, b) {
    return a.seq - b.seq;
}
export function dayView(log, day, settings) {
    const events = merge(log, []).filter((e) => e.day <= day);
    const state = events.reduce(update, emptyState);
    const all = [...state.tasks.values()].sort(bySeq);
    const roots = all.filter((t) => t.parent === undefined || !state.tasks.has(t.parent));
    const critical = [];
    const general = [];
    for (const root of roots) {
        const rootRow = dayRow(state, root, day, settings, 0);
        if (rootRow === undefined)
            continue;
        const rows = [rootRow];
        for (const child of all.filter((t) => t.parent === root.id)) {
            const childRow = dayRow(state, child, day, settings, 1);
            if (childRow !== undefined)
                rows.push(childRow);
        }
        (isCritical(state, root) ? critical : general).push(...rows);
    }
    // Retired: closed by hand, or too old. Roots that retired by age; any task retired by hand.
    const retired = [];
    for (const task of all) {
        const own = task.close === "retired";
        const aged = task.parent === undefined && closing(state, task, day, settings).close === "retired";
        if (own || aged)
            retired.push(toRow(task, "open", day, task.parent === undefined ? 0 : 1));
    }
    return { day, critical, general, retired };
}
