import test from "node:test";
import assert from "node:assert/strict";
import { fileName, parseName, toPull, toPush } from "../src/sync.js";
import type { Event } from "../src/core.js";

// An event of a device with the given seq.
function ev(device: string, seq: number): Event {
  return {
    id: `${device}-${seq}`, n: seq, seq, parent: null,
    t: "2026-03-01T10:00:00.000Z", day: "2026-03-01", device,
    action: { kind: "Added", task: `${device}-${seq}`, text: "x" },
  };
}
const seqs = (events: readonly Event[]) => events.map((e) => e.seq);

test("file names round-trip; other paths give undefined", () => {
  const batch = { device: "dev-aaaa", from: 41, to: 43 };
  assert.equal(fileName(batch), "log/dev-aaaa/000041-000043.jsonl");
  assert.deepEqual(parseName(fileName(batch)), batch);
  assert.equal(parseName("README.md"), undefined);
  assert.equal(parseName("log/dev-aaaa/41-43.jsonl"), undefined);
  assert.equal(parseName("log/dev-aaaa/000043-000041.jsonl"), undefined);
});

test("pull: a file with a seq we lack, from any device", () => {
  const log = [ev("dev-a", 1), ev("dev-a", 2), ev("dev-b", 1)];
  const paths = [
    "README.md",
    "log/dev-a/000001-000002.jsonl", // fully ours
    "log/dev-b/000001-000002.jsonl", // seq 2 of dev-b is missing
    "log/dev-a/000003-000003.jsonl", // our own device, but we lack it (new browser)
  ];
  assert.deepEqual(toPull(paths, log), ["log/dev-b/000001-000002.jsonl", "log/dev-a/000003-000003.jsonl"]);
});

test("push: own events above the highest pushed seq, never other devices'", () => {
  const log = [ev("dev-a", 1), ev("dev-a", 2), ev("dev-a", 3), ev("dev-b", 1), ev("dev-b", 2)];
  const paths = ["log/dev-a/000001-000002.jsonl", "log/dev-b/000001-000002.jsonl"];
  assert.deepEqual(seqs(toPush(paths, log, "dev-a")), [3]);
  assert.deepEqual(seqs(toPush([], log, "dev-a")), [1, 2, 3]);
  assert.deepEqual(seqs(toPush(["log/dev-a/000001-000003.jsonl"], log, "dev-a")), []);
  assert.ok(toPush([], log, "dev-a").every((e) => e.device === "dev-a"));
});
