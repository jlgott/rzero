// Which files to pull and which events to push. Pure: no fetch, no DOM, no storage.
// The data repo holds write-once files: log/<device>/<from>-<to>.jsonl (seq from..to, 6 digits each).
import type { Event } from "./core.js";

export type Batch = { readonly device: string; readonly from: number; readonly to: number };

function pad(n: number): string {
  return String(n).padStart(6, "0");
}

export function fileName(batch: Batch): string {
  return `log/${batch.device}/${pad(batch.from)}-${pad(batch.to)}.jsonl`;
}

// The batch a path names, or undefined for any other path.
export function parseName(path: string): Batch | undefined {
  const found = /^log\/([^/]+)\/(\d{6})-(\d{6})\.jsonl$/.exec(path);
  if (found === null) return undefined;
  const from = Number(found[2]);
  const to = Number(found[3]);
  if (from < 1 || from > to) return undefined;
  return { device: found[1] ?? "", from, to };
}

// Does this log hold every seq of the batch?
function hasAll(have: ReadonlySet<string>, batch: Batch): boolean {
  for (let seq = batch.from; seq <= batch.to; seq += 1) {
    if (!have.has(`${batch.device}/${seq}`)) return false;
  }
  return true;
}

// Paths in the repo that hold a seq this log does not have (any device, own device too).
export function toPull(paths: readonly string[], log: readonly Event[]): readonly string[] {
  const have = new Set(log.map((e) => `${e.device}/${e.seq}`));
  return paths.filter((path) => {
    const batch = parseName(path);
    return batch !== undefined && !hasAll(have, batch);
  });
}

// This device's events with seq above the highest `to` of its own files in the repo, in seq order.
export function toPush(paths: readonly string[], log: readonly Event[], device: string): readonly Event[] {
  const pushed = paths.reduce((top, path) => {
    const batch = parseName(path);
    return batch !== undefined && batch.device === device ? Math.max(top, batch.to) : top;
  }, 0);
  return log.filter((e) => e.device === device && e.seq > pushed).sort((a, b) => a.seq - b.seq);
}
