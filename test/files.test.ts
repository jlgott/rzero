import test from "node:test";
import assert from "node:assert/strict";
import { fromJsonl, toJsonl } from "../src/files.js";
import type { Event } from "../src/core.js";

const good = (id: string, task = "a"): string =>
  JSON.stringify({
    id, n: 1, seq: 1, parent: null, t: "2026-03-01T10:00:00.000Z", day: "2026-03-01",
    device: "dev-a", action: "Added", task, text: task,
  });
const bad = (patch: Record<string, unknown>): string =>
  JSON.stringify({ ...JSON.parse(good("x")), ...patch });

test("export then import gives the same events", () => {
  const log: readonly Event[] = [
    { id: "1", n: 1, seq: 1, parent: null, t: "2026-03-01T10:00:00.000Z", day: "2026-03-01", device: "dev-a",
      action: { kind: "Added", task: "a", text: "[Xmas] cards" } },
    { id: "2", n: 2, seq: 2, parent: "1", t: "2026-03-01T11:00:00.000Z", day: "2026-03-01", device: "dev-b",
      action: { kind: "Completed", task: "a" } },
  ];
  assert.deepEqual(fromJsonl(toJsonl(log)), { events: log, skipped: 0 });
});

test("bad lines are skipped and counted: bad JSON, missing field, bad day, bad time", () => {
  const lines = [
    good("1"),
    "{not json",
    bad({ device: undefined }),
    bad({ day: "26-3-1" }),
    bad({ day: "2026-02-31" }),
    bad({ t: "yesterday" }),
  ];
  const got = fromJsonl(lines.join("\n"));
  assert.equal(got.events.length, 1);
  assert.equal(got.skipped, 5);
});

test("blank lines are not counted", () => {
  const got = fromJsonl(`\n${good("1")}\n\n   \n${good("2")}\n`);
  assert.equal(got.events.length, 2);
  assert.equal(got.skipped, 0);
});

test("a truncated last line is skipped, the lines before it still import", () => {
  const cut = good("3").slice(0, 40);
  const got = fromJsonl(`${good("1")}\n${good("2")}\n${cut}`);
  assert.deepEqual(got.events.map((e) => e.id), ["1", "2"]);
  assert.equal(got.skipped, 1);
});

test("a file with no valid line gives no events and the right count", () => {
  const got = fromJsonl("nope\n{}\n[1]\n");
  assert.deepEqual(got, { events: [], skipped: 3 });
});

test("only the app's own UTC time format is accepted", () => {
  const got = fromJsonl([
    good("1"),
    bad({ t: "2026-12-18T20:00:00+10:00" }),
    bad({ t: "2026-12-18T10:00:00Z" }),
  ].join("\n"));
  assert.equal(got.events.length, 1);
  assert.equal(got.skipped, 2);
});

test("a line without n is skipped", () => {
  const got = fromJsonl([good("1"), bad({ n: undefined })].join("\n"));
  assert.equal(got.events.length, 1);
  assert.equal(got.skipped, 1);
});
