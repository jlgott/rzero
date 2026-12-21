// Wiring only: load the log, draw the screen, turn button presses into events.
import { addDays, dayView, defaultSettings, merge, stamp } from "./core.js";
import type { Action, Event, Settings } from "./core.js";
import { append, askPersist, loadAll } from "./store.js";
import { exportFile, fromJsonl, importFile, toJsonl } from "./files.js";
import { busy, render } from "./view.js";
import { fileName, toPull, toPush } from "./sync.js";
import { get, isSyncProblem, list, loadConfig, parseCode, put, saveConfig } from "./github.js";
import type { SyncConfig } from "./github.js";

// ---------- edges: clock, device, settings ----------

function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const dayOfMonth = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${dayOfMonth}`;
}

// The saved name, if this browser's log holds an event of it. Else a new device: new name.
function loadDevice(log: readonly Event[]): string {
  const saved = localStorage.getItem("rzero.device");
  if (saved !== null && log.some((e) => e.device === saved)) return saved;
  const made = "dev-" + crypto.randomUUID().slice(0, 4);
  localStorage.setItem("rzero.device", made);
  return made;
}

function loadSettings(): Settings {
  const days = Number(localStorage.getItem("rzero.retireAfterDays"));
  return days > 0 ? { retireAfterDays: days } : defaultSettings;
}

// ---------- the app's few variables ----------

const root = document.getElementById("app") as HTMLElement;
let device = ""; // set in start(), once the log is loaded
const settings = loadSettings();
let log: readonly Event[] = [];
let today = localDay(new Date());
let shown = today; // the day on screen
let showRetired = false;
let tag: string | null = null; // view only: show just this project
let message = "";

// ---------- draw ----------

function draw(): void {
  render(
    root,
    { view: dayView(log, showRetired ? today : shown, settings), today, showRetired, tag, message },
    {
      send, newId: () => crypto.randomUUID(), redraw: draw,
      goPrev: () => go(addDays(shown, -1)),
      goNext: () => go(addDays(shown, 1)),
      goToday: leaveRetired,
      setTag: (next) => { tag = next; draw(); },
      toggleRetired: () => (showRetired ? leaveRetired() : enterRetired()),
      doExport,
      doImport: importLog,
      doSync,
    },
  );
}

// Leaving the Retired screen, any way, lands on today.
function leaveRetired(): void {
  showRetired = false;
  go(today);
}

function enterRetired(): void {
  showRetired = true;
  message = "";
  draw();
}

function go(day: string): void {
  shown = day > today ? today : day;
  message = "";
  draw();
}

// ---------- actions -> events ----------

const SAVE_FAILED = "Could not save. Nothing was changed.";

function makeEvent(log: readonly Event[], action: Action): Event {
  return {
    id: crypto.randomUUID(), ...stamp(log, device, action.task),
    t: new Date().toISOString(), day: today, device, action,
  };
}

// Make the events one after another, each stamped against the log that holds the earlier ones.
function makeEvents(base: readonly Event[], actions: readonly Action[]): readonly Event[] {
  const [first, ...rest] = actions;
  if (first === undefined) return [];
  const event = makeEvent(base, first);
  return [event, ...makeEvents(merge(base, [event]), rest)];
}

async function send(actions: readonly Action[]): Promise<void> {
  checkToday();
  try {
    const events = makeEvents(await loadAll(), actions);
    await append(events);
    log = merge(log, events);
    message = "";
    syncSoon();
  } catch {
    message = SAVE_FAILED;
  }
  draw();
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function skippedText(skipped: number): string {
  return plural(skipped, "bad line");
}

// Export what is on disk now, so events from a second tab are in the file.
async function doExport(): Promise<void> {
  try {
    exportFile(await loadAll(), device, today);
  } catch {
    message = "Could not read the data to export.";
    draw();
  }
}

async function importLog(): Promise<void> {
  const imported = await importFile();
  if (imported === undefined) return;
  const { events, skipped } = imported;
  if (events.length === 0) {
    const more = skipped > 0 ? ` Skipped ${skippedText(skipped)}.` : "";
    message = `Nothing imported: no valid lines found.${more}`;
    draw();
    return;
  }
  try {
    const known = new Set(log.map((e) => e.id));
    const fresh = events.filter((e) => !known.has(e.id));
    await append(fresh);
    log = merge(log, fresh);
    const more = skipped > 0 ? `, skipped ${skippedText(skipped)}` : "";
    message = `Imported ${plural(fresh.length, "new event")}${more}.`;
  } catch {
    message = SAVE_FAILED;
  }
  draw();
}

// ---------- sync ----------

let syncing = false;
let syncAuthFailed = false;
let syncAgain: "no" | "quiet" | "manual" = "no"; // a sync was asked for while one was running; manual wins
let syncTimer: number | undefined;

// Pull the files that hold events we lack, then push our own new events as one new file.
async function syncOnce(config: SyncConfig): Promise<{ readonly pulled: number; readonly pushed: number }> {
  const paths = await list(config);
  const disk = await loadAll();
  const known = new Set(disk.map((e) => e.id));
  let pulled = 0;
  for (const path of toPull(paths, disk)) {
    const fresh = fromJsonl(await get(config, path)).events.filter((e) => !known.has(e.id));
    await append(fresh);
    for (const e of fresh) known.add(e.id);
    pulled += fresh.length;
  }
  const disk2 = await loadAll();
  const mine = toPush(paths, disk2, device);
  const first = mine[0];
  const last = mine[mine.length - 1];
  if (first !== undefined && last !== undefined) {
    await put(config, fileName({ device, from: first.seq, to: last.seq }), toJsonl(mine));
  }
  log = merge(log, disk2); // a send during the network wait is on disk too
  return { pulled, pushed: mine.length };
}

async function sync(manual: boolean): Promise<void> {
  const config = loadConfig();
  if (config === undefined) return;
  if (syncing) {
    if (manual || syncAgain === "no") syncAgain = manual ? "manual" : "quiet";
    return;
  }
  syncing = true;
  try {
    const { pulled, pushed } = await syncOnce(config);
    syncAuthFailed = false;
    if (manual) message = `Synced: ${pulled} new, ${pushed} sent.`;
  } catch (problem) {
    if (isSyncProblem(problem) && problem.kind === "auth") {
      syncAuthFailed = true;
      message = "Sync stopped. Check the pairing code: tap sync.";
    } else if (manual) {
      message = "Could not sync. Will try again.";
    }
  }
  syncing = false;
  if (manual || !busy()) draw(); // else `log` and `message` are set; the next draw from a user action shows them
  if (syncAgain !== "no") {
    const again = syncAgain === "manual";
    syncAgain = "no";
    void sync(again);
  }
}

// A moment after a send, push once, however many taps came before.
function syncSoon(): void {
  window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => void sync(false), 3000);
}

// The menu word: ask for a pairing code if there is none or the token was refused; else sync now.
function doSync(): void {
  if (loadConfig() !== undefined && !syncAuthFailed) {
    void sync(true);
    return;
  }
  const answer = window.prompt("Pairing code (owner/repo token):");
  if (answer === null) return;
  const config = parseCode(answer);
  if (config === undefined) {
    message = "That pairing code is not valid.";
    draw();
    return;
  }
  saveConfig(config);
  syncAuthFailed = false;
  void sync(true);
}

// ---------- start ----------

// A new day: move to it, unless the user was browsing an older day.
function checkToday(): void {
  const now = localDay(new Date());
  if (now === today) return;
  if (shown === today) shown = now;
  today = now;
  draw();
}

async function start(): Promise<void> {
  if ("serviceWorker" in navigator) void navigator.serviceWorker.register("sw.js").catch(() => undefined);
  try {
    const persisted = await askPersist();
    log = await loadAll();
    device = loadDevice(log);
    if (!persisted) message = "Browser may clear your data. Export often.";
  } catch {
    message = "Could not open the saved data. Reload the app.";
    draw();
    return;
  }
  draw();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      checkToday();
      void sync(false);
    }
  });
  window.addEventListener("online", () => void sync(false));
  void sync(false);
}

void start();
