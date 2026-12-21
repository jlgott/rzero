const kinds = [
    "Added", "Edited", "Marked", "Unmarked", "MadeCritical",
    "MadeGeneral", "Completed", "WorkedOn", "Undone", "Retired", "Restored",
];
export function toLine(event) {
    const { kind, ...fields } = event.action;
    const { id, n, seq, parent, t, day, device } = event;
    return JSON.stringify({ id, n, seq, parent, t, day, device, action: kind, ...fields });
}
export function toJsonl(log) {
    return log.map((e) => toLine(e) + "\n").join("");
}
function isRecord(x) {
    return typeof x === "object" && x !== null;
}
// A day like 2026-02-28: right shape and a real calendar date.
function isDay(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
        return false;
    const date = new Date(`${day}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}
// Only the app's own format: UTC ISO with milliseconds, so the sort by `t` is sound.
function isTime(t) {
    const ms = Date.parse(t);
    return !Number.isNaN(ms) && new Date(ms).toISOString() === t;
}
// A counter: a whole number, 1 or more.
function isCount(x) {
    return typeof x === "number" && Number.isInteger(x) && x >= 1;
}
// A line to an event, or undefined if it is not a valid event.
export function fromLine(line) {
    let raw;
    try {
        raw = JSON.parse(line);
    }
    catch {
        return undefined;
    }
    if (!isRecord(raw))
        return undefined;
    const { id, n, seq, parent, t, day, device, action, ...fields } = raw;
    if (typeof id !== "string" || typeof t !== "string")
        return undefined;
    if (typeof day !== "string" || typeof device !== "string")
        return undefined;
    if (!isDay(day) || !isTime(t))
        return undefined;
    if (!isCount(n) || !isCount(seq))
        return undefined;
    if (typeof parent !== "string" && parent !== null)
        return undefined;
    if (typeof action !== "string" || !kinds.includes(action))
        return undefined;
    if (typeof fields.task !== "string")
        return undefined;
    const wantsText = action === "Added" || action === "Edited";
    if (wantsText && typeof fields.text !== "string")
        return undefined;
    const parsed = { ...fields, kind: action };
    return { id, n, seq, parent, t, day, device, action: parsed };
}
export function fromJsonl(text) {
    const events = [];
    let skipped = 0;
    for (const line of text.split("\n")) {
        if (line.trim() === "")
            continue;
        const event = fromLine(line);
        if (event === undefined)
            skipped += 1;
        else
            events.push(event);
    }
    return { events, skipped };
}
// Download the whole log as a file.
export function exportFile(log, device, day) {
    const blob = new Blob([toJsonl(log)], { type: "application/x-ndjson" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `rzero-${device}-${day}.jsonl`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000); // not at once: the download may still be reading it
}
// Let the user pick a .jsonl file. Gives what is in it (undefined if cancelled).
export function importFile() {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".jsonl,.json,.txt,application/x-ndjson,text/plain";
        input.onchange = async () => {
            const file = input.files?.[0];
            resolve(file === undefined ? undefined : fromJsonl(await file.text()));
        };
        input.addEventListener("cancel", () => resolve(undefined));
        input.click();
    });
}
