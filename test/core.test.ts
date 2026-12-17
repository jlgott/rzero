import test from "node:test";
import assert from "node:assert/strict";
import { defaultSettings, dayView, merge } from "../src/core.js";
import type { Action, Event } from "../src/core.js";

// Make an event. A counter keeps `t` increasing, so the log order is the call order.
let count = 0;
function ev(day: string, action: Action, device = "dev-a"): Event {
  count += 1;
  const n = String(count).padStart(6, "0");
  return { id: `id-${n}`, t: `${day}T10:00:00.${n}Z`, day, device, action };
}
const add = (day: string, task: string, parent?: string) =>
  ev(day, { kind: "Added", task, text: task, parent });
const texts = (rows: readonly { text: string }[]) => rows.map((r) => r.text);
const view = (log: readonly Event[], day: string) => dayView(log, day, defaultSettings);

test("new tasks are appended to the bottom of general", () => {
  const log = [add("2026-03-01", "a"), add("2026-03-01", "b"), add("2026-03-01", "c")];
  assert.deepEqual(texts(view(log, "2026-03-01").general), ["a", "b", "c"]);
});

test("completed task shows today, is gone tomorrow", () => {
  const log = [add("2026-03-01", "a"), ev("2026-03-01", { kind: "Completed", task: "a" })];
  const today = view(log, "2026-03-01").general;
  assert.equal(today.length, 1);
  assert.equal(today[0]?.status, "done");
  assert.deepEqual(view(log, "2026-03-02").general, []);
});

test("worked on: original shows worked today, rewrite sits at the bottom, only rewrite carries on", () => {
  const log = [
    add("2026-03-01", "big"), add("2026-03-01", "other"),
    ev("2026-03-02", { kind: "WorkedOn", task: "big" }),
    ev("2026-03-02", { kind: "Added", task: "big2", text: "rest of big" }),
  ];
  const day2 = view(log, "2026-03-02").general;
  assert.deepEqual(texts(day2), ["big", "other", "rest of big"]);
  assert.equal(day2[0]?.status, "worked");
  assert.deepEqual(texts(view(log, "2026-03-03").general), ["other", "rest of big"]);
});

test("marks clear on the next day", () => {
  const log = [add("2026-03-01", "a"), ev("2026-03-01", { kind: "Marked", task: "a" })];
  assert.equal(view(log, "2026-03-01").general[0]?.marked, true);
  assert.equal(view(log, "2026-03-02").general[0]?.marked, false);
});

test("critical sits on top and never auto-retires", () => {
  const log = [
    add("2026-01-01", "a"), add("2026-01-01", "crit"),
    ev("2026-01-01", { kind: "MadeCritical", task: "crit" }),
  ];
  const day1 = view(log, "2026-01-01");
  assert.deepEqual(texts(day1.critical), ["crit"]);
  assert.deepEqual(texts(day1.general), ["a"]);
  const later = view(log, "2026-06-01");
  assert.deepEqual(texts(later.critical), ["crit"]);
  assert.deepEqual(later.general, []);
});

test("auto-retires after 14 days; restore goes to the bottom", () => {
  const log = [add("2026-01-01", "a"), add("2026-01-02", "b")];
  assert.deepEqual(texts(view(log, "2026-01-15").general), ["a", "b"]); // 14 days: still active
  const day16 = view(log, "2026-01-16");
  assert.deepEqual(texts(day16.general), ["b"]);
  assert.deepEqual(texts(day16.retired), ["a"]);
  const restored = [...log, ev("2026-01-16", { kind: "Restored", task: "a" })];
  const after = view(restored, "2026-01-16");
  assert.deepEqual(texts(after.general), ["b", "a"]);
  assert.deepEqual(after.retired, []);
});

test("subtask shows under its parent and closes with it", () => {
  const log = [
    add("2026-03-01", "p"), add("2026-03-01", "other"), add("2026-03-01", "s", "p"),
  ];
  const open = view(log, "2026-03-01").general;
  assert.deepEqual(texts(open), ["p", "s", "other"]);
  assert.deepEqual(open.map((r) => r.depth), [0, 1, 0]);
  const done = [...log, ev("2026-03-02", { kind: "Completed", task: "p" })];
  const day2 = view(done, "2026-03-02").general;
  assert.deepEqual(day2.map((r) => r.status), ["done", "done", "open"]);
  assert.deepEqual(texts(view(done, "2026-03-03").general), ["other"]);
});

test("merge drops duplicate ids and sorts by time, device, id", () => {
  const x = ev("2026-03-01", { kind: "Added", task: "x", text: "x" }, "dev-b");
  const y = ev("2026-03-02", { kind: "Added", task: "y", text: "y" }, "dev-a");
  const z = ev("2026-03-01", { kind: "Added", task: "z", text: "z" }, "dev-a");
  const merged = merge([y, x], [x, z]);
  assert.equal(merged.length, 3);
  assert.deepEqual(merged.map((e) => e.id), [x.id, z.id, y.id]);
});
