// Export the log to a .jsonl file, and read one back.
// One line per event, action fields flat: {"id","n","seq","parent","t","day","device","action":"Added","task":...}
import type { Action, Event } from "./core.js";

const kinds = [
  "Added", "Edited", "Marked", "Unmarked", "MadeCritical",
  "MadeGeneral", "Completed", "WorkedOn", "Undone", "Retired", "Restored",
];

export function toLine(event: Event): string {
  const { kind, ...fields } = event.action;
  const { id, n, seq, parent, t, day, device } = event;
  return JSON.stringify({ id, n, seq, parent, t, day, device, action: kind, ...fields });
}

export function toJsonl(log: readonly Event[]): string {
  return log.map((e) => toLine(e) + "\n").join("");
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null;
}

// A day like 2026-02-28: right shape and a real calendar date.
function isDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

// Only the app's own format: UTC ISO with milliseconds, so the sort by `t` is sound.
function isTime(t: string): boolean {
  const ms = Date.parse(t);
  return !Number.isNaN(ms) && new Date(ms).toISOString() === t;
}

// A counter: a whole number, 1 or more.
function isCount(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x) && x >= 1;
}

// A line to an event, or undefined if it is not a valid event.
export function fromLine(line: string): Event | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRecord(raw)) return undefined;
  const { id, n, seq, parent, t, day, device, action, ...fields } = raw;
  if (typeof id !== "string" || typeof t !== "string") return undefined;
  if (typeof day !== "string" || typeof device !== "string") return undefined;
  if (!isDay(day) || !isTime(t)) return undefined;
  if (!isCount(n) || !isCount(seq)) return undefined;
  if (typeof parent !== "string" && parent !== null) return undefined;
  if (typeof action !== "string" || !kinds.includes(action)) return undefined;
  if (typeof fields.task !== "string") return undefined;
  const wantsText = action === "Added" || action === "Edited";
  if (wantsText && typeof fields.text !== "string") return undefined;
  const parsed = { ...fields, kind: action } as unknown as Action;
  return { id, n, seq, parent, t, day, device, action: parsed };
}

// What a file gave: the valid events, and how many non-blank lines were bad.
export type Imported = {
  readonly events: readonly Event[];
  readonly skipped: number;
};

export function fromJsonl(text: string): Imported {
  const events: Event[] = [];
  let skipped = 0;
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const event = fromLine(line);
    if (event === undefined) skipped += 1;
    else events.push(event);
  }
  return { events, skipped };
}

// Download the whole log as a file.
export function exportFile(log: readonly Event[], device: string, day: string): void {
  const blob = new Blob([toJsonl(log)], { type: "application/x-ndjson" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `rzero-${device}-${day}.jsonl`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000); // not at once: the download may still be reading it
}

// Let the user pick a .jsonl file. Gives what is in it (undefined if cancelled).
export function importFile(): Promise<Imported | undefined> {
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
