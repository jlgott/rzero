import test from "node:test";
import assert from "node:assert/strict";
import { defaultSettings, dayView, merge, parseTag, stamp } from "../src/core.js";
import type { Action, Event } from "../src/core.js";

// Make an event. A counter gives each one the next `n`, so the log order is the call order.
let count = 0;
function ev(day: string, action: Action, device = "dev-a"): Event {
  count += 1;
  const n = String(count).padStart(6, "0");
  return { id: `id-${n}`, n: count, seq: count, parent: null, t: `${day}T10:00:00.${n}Z`, day, device, action };
}
const add = (day: string, task: string) =>
  ev(day, { kind: "Added", task, text: task });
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

test("a leading [Tag] becomes the row's tag", () => {
  const log = [
    ev("2026-03-01", { kind: "Added", task: "p", text: "[Xmas] buy gifts" }),
    ev("2026-03-01", { kind: "Added", task: "q", text: "plain [not a tag]" }),
  ];
  const rows = view(log, "2026-03-01").general;
  assert.deepEqual(rows.map((r) => r.tag), ["Xmas", null]);
  assert.deepEqual(texts(rows), ["buy gifts", "plain [not a tag]"]);
});

test("merge drops duplicate ids and sorts by n, device, id", () => {
  const x = ev("2026-03-01", { kind: "Added", task: "x", text: "x" }, "dev-b");
  const y = ev("2026-03-02", { kind: "Added", task: "y", text: "y" }, "dev-a");
  const z = { ...ev("2026-03-01", { kind: "Added", task: "z", text: "z" }, "dev-a"), n: x.n };
  const merged = merge([y, x], [x, z]);
  assert.equal(merged.length, 3);
  assert.deepEqual(merged.map((e) => e.id), [z.id, x.id, y.id]);
});

test("merge orders by n even when t says the opposite", () => {
  const early = { ...ev("2026-03-01", { kind: "Added", task: "e", text: "e" }), n: 2, t: "2026-03-01T01:00:00.000Z" };
  const late = { ...ev("2026-03-01", { kind: "Added", task: "l", text: "l" }), n: 1, t: "2026-03-01T23:00:00.000Z" };
  assert.deepEqual(merge([early, late], []).map((e) => e.id), [late.id, early.id]);
});

test("stamp: empty log, a second device, a second event on the same task", () => {
  assert.deepEqual(stamp([], "dev-a", "t1"), { n: 1, seq: 1, parent: null });
  const first = { ...ev("2026-03-01", { kind: "Added", task: "t1", text: "t1" }), n: 1, seq: 1 };
  assert.deepEqual(stamp([first], "dev-b", "t2"), { n: 2, seq: 1, parent: null });
  assert.deepEqual(stamp([first], "dev-a", "t1"), { n: 2, seq: 2, parent: first.id });
});

test("undone: a crossed-off task is open again, in the same place", () => {
  const log = [
    add("2026-03-01", "a"), add("2026-03-01", "b"),
    ev("2026-03-01", { kind: "Completed", task: "a" }),
    ev("2026-03-01", { kind: "Undone", task: "a" }),
  ];
  const rows = view(log, "2026-03-01").general;
  assert.deepEqual(texts(rows), ["a", "b"]);
  assert.equal(rows[0]?.status, "open");
});

test("parseTag: [Tag] and Tag: make a project; urls and plain text do not", () => {
  assert.deepEqual(parseTag("Xmas: buy gifts"), { tag: "Xmas", text: "buy gifts" });
  assert.deepEqual(parseTag("[Xmas] buy gifts"), { tag: "Xmas", text: "buy gifts" });
  assert.deepEqual(parseTag("http://x.com"), { tag: null, text: "http://x.com" });
  assert.deepEqual(parseTag("plain text"), { tag: null, text: "plain text" });
});

test("retired list: newest first, with the day each was retired", () => {
  const log = [
    add("2026-03-01", "auto"),
    add("2026-03-10", "hand"),
    ev("2026-03-12", { kind: "Retired", task: "hand" }),
  ];
  const retired = view(log, "2026-03-20").retired;
  assert.deepEqual(texts(retired), ["auto", "hand"]);
  assert.deepEqual(retired.map((r) => r.retiredOn), ["2026-03-16", "2026-03-12"]);
});

test("moving a long-critical task back to general restarts the retire count", () => {
  const log = [
    add("2026-01-01", "a"), ev("2026-01-01", { kind: "MadeCritical", task: "a" }),
    ev("2026-01-31", { kind: "MadeGeneral", task: "a" }),
  ];
  assert.deepEqual(texts(view(log, "2026-02-01").general), ["a"]);
});
