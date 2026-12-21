import { test, expect } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page, TestInfo } from "@playwright/test";
import { installFakeGithub, newStore, REPO, TOKEN } from "./fake-github";
import type { Store } from "./fake-github";

// ---------- helpers ----------

// A "device": its own browser context (own storage), routed to the shared fake GitHub.
type Dev = { readonly page: Page; code: string };
type Ev = { readonly id: string; readonly seq: number; readonly device: string; readonly action: { readonly kind: string; readonly text?: string } };

async function device(browser: Browser, store: Store, options: BrowserContextOptions = {}): Promise<Dev> {
  const context = await browser.newContext({ serviceWorkers: "block", colorScheme: "light", ...options });
  await installFakeGithub(context, store);
  const page = await context.newPage();
  const dev: Dev = { page, code: `${REPO} ${TOKEN}` };
  page.on("dialog", (dialog) => void dialog.accept(dev.code));
  await page.goto("/");
  await expect(page.locator("form.add input")).toBeVisible();
  return dev;
}

async function addTask(page: Page, typed: string, shown = typed): Promise<void> {
  const input = page.locator("form.add input");
  await input.fill(typed);
  await input.press("Enter");
  await expect(page.locator("li.row").filter({ hasText: shown })).toBeVisible();
}

const row = (page: Page, text: string) => page.locator("li.row").filter({ hasText: text });

async function menu(page: Page, word: string): Promise<void> {
  await page.locator("button.menu").click();
  await page.locator(".words").getByRole("button", { name: word, exact: true }).click();
}

// Tap "sync" and give the message it shows.
async function sync(dev: Dev): Promise<string> {
  await dev.page.evaluate(() => document.querySelector("p.message")?.setAttribute("data-old", "1"));
  await menu(dev.page, "sync");
  const message = dev.page.locator("p.message:not([data-old])");
  await message.waitFor({ timeout: 8000 });
  return (await message.textContent()) ?? "";
}

async function unfold(page: Page, text: string): Promise<void> {
  await row(page, text).locator("button.mark").click();
}

async function markDone(page: Page, text: string): Promise<void> {
  await unfold(page, text);
  await page.locator("li.unfolded .actions").getByRole("button", { name: "done", exact: true }).click();
}

async function editText(page: Page, text: string, next: string): Promise<void> {
  await unfold(page, text);
  await page.locator("li.unfolded button.full").click();
  const field = page.locator("textarea.edit");
  await field.fill(next);
  await field.press("Enter");
  await expect(row(page, next)).toBeVisible();
}

// Every row as "<classes>|<text>", in order.
function rows(page: Page): Promise<string[]> {
  return page.locator("li.row").evaluateAll((items) => items.map((item) => `${item.className}|${item.textContent ?? ""}`));
}

// The events saved in the browser (IndexedDB "rzero", store "log").
function saved(page: Page): Promise<Ev[]> {
  return page.evaluate(() => new Promise<Ev[]>((resolve, reject) => {
    const open = indexedDB.open("rzero");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const all = db.transaction("log").objectStore("log").getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => { db.close(); resolve(all.result as Ev[]); };
    };
  }));
}

const deviceName = (page: Page) => page.evaluate(() => localStorage.getItem("rzero.device") ?? "");

// Screenshots in light and dark: <project>-<name>-<scheme>.png
async function shoot(page: Page, info: TestInfo, name: string): Promise<void> {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `shots/${info.project.name}-${name}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

// Test 7: nothing dropped.
async function assertNothingDropped(store: Store, a: Dev, b: Dev): Promise<void> {
  const onA = await saved(a.page);
  const onB = await saved(b.page);
  const idsA = onA.map((e) => e.id).sort();
  const idsB = onB.map((e) => e.id).sort();
  expect(idsA).toEqual(idsB);
  const inStore = new Set<string>();
  for (const text of store.files.values()) {
    for (const line of text.split("\n").filter((l) => l !== "")) inStore.add((JSON.parse(line) as Ev).id);
  }
  for (const id of idsA) expect(inStore.has(id), `event ${id} is in a file in the store`).toBe(true);
  const seqs = new Map<string, number[]>();
  for (const e of onA) seqs.set(e.device, [...(seqs.get(e.device) ?? []), e.seq]);
  for (const [name, list] of seqs) {
    const sorted = [...list].sort((x, y) => x - y);
    expect(sorted, `seq of ${name}`).toEqual(sorted.map((_, i) => i + 1));
  }
  expect(store.requests.filter((r) => r.method !== "GET" && r.method !== "PUT")).toEqual([]);
  expect(store.requests.filter((r) => r.method === "PUT" && r.status !== 201)).toEqual([]);
}

const three = ["Task one", "Task two", "Task three"];

async function threeTasks(page: Page): Promise<void> {
  for (const text of three) await addTask(page, text);
}

// ---------- tests ----------

test("1 first push", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await threeTasks(a.page);
  expect(await sync(a)).toBe("Synced: 0 new, 3 sent.");
  const name = await deviceName(a.page);
  expect([...store.files.keys()]).toEqual([`log/${name}/000001-000003.jsonl`]);
  expect([...store.files.values()][0]?.split("\n").filter((l) => l !== "")).toHaveLength(3);
});

test("2 second device", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await threeTasks(a.page);
  await sync(a);
  const b = await device(browser, store);
  await sync(b);
  expect(await rows(b.page)).toHaveLength(3);
  expect(await rows(b.page)).toEqual(await rows(a.page));
});

test("3 a change travels", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await threeTasks(a.page);
  await sync(a);
  const b = await device(browser, store);
  await sync(b);
  await markDone(b.page, "Task two");
  await sync(b);
  await sync(a);
  await expect(row(a.page, "Task two")).toHaveClass(/done/);
  expect(await rows(a.page)).toEqual(await rows(b.page));
});

test("4 automatic push", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await sync(a);
  expect(store.files.size).toBe(0);
  await addTask(a.page, "Auto task");
  await expect.poll(() => store.files.size, { timeout: 6000 }).toBe(1);
  expect([...store.files.keys()][0]).toMatch(/^log\/dev-[^/]+\/000001-000001\.jsonl$/);
});

test("5 fork on different things", async ({ browser }, info) => {
  const store = newStore();
  const a = await device(browser, store);
  for (const [typed, shown] of [["! Pay rent", "Pay rent"], ["Call plumber", ""], ["Buy milk", ""], ["Xmas: wrap gifts", "wrap gifts"], ["Water plants", ""], ["Email Sam", ""]]) {
    await addTask(a.page, typed ?? "", shown === "" ? typed : shown);
  }
  await row(a.page, "Buy milk").locator("button.dot").click();
  await markDone(a.page, "Call plumber");
  expect(await sync(a)).toBe("Synced: 0 new, 9 sent.");
  await shoot(a.page, info, "synced-message");
  await a.page.locator("button.day").click(); // back to today: the message goes
  await shoot(a.page, info, "day-list");
  await a.page.locator("button.menu").click();
  await shoot(a.page, info, "menu");
  await unfold(a.page, "Email Sam");
  await a.page.locator("li.unfolded button.full").click();
  await shoot(a.page, info, "editor");
  await a.page.locator("textarea.edit").press("Escape");

  const b = await device(browser, store);
  await sync(b);
  expect(await rows(b.page)).toEqual(await rows(a.page));

  await a.page.context().setOffline(true);
  await editText(a.page, "Water plants", "Water the ferns");
  expect(await sync(a)).toBe("Could not sync. Will try again."); // offline really is offline
  await markDone(b.page, "Water plants");
  await sync(b);
  await a.page.context().setOffline(false);
  await sync(a);
  await sync(b);
  await sync(a);

  const same = await rows(a.page);
  expect(await rows(b.page)).toEqual(same);
  for (const page of [a.page, b.page]) {
    await expect(row(page, "Water the ferns")).toHaveClass(/done/);
    await expect(row(page, "Water plants")).toHaveCount(0);
  }
  await assertNothingDropped(store, a, b);
});

test("6 fork on the same text", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await threeTasks(a.page);
  await sync(a);
  const b = await device(browser, store);
  await sync(b);

  await a.page.context().setOffline(true);
  await editText(a.page, "Task two", "Two from A");
  await editText(b.page, "Task two", "Two from B");
  expect(await sync(a)).toBe("Could not sync. Will try again."); // offline really is offline
  await sync(b);
  await a.page.context().setOffline(false);
  await sync(a);
  await sync(b);
  await sync(a);

  const same = await rows(a.page);
  expect(await rows(b.page)).toEqual(same);
  expect(same.filter((r) => /Two from [AB]/.test(r))).toHaveLength(1);
  for (const dev of [a, b]) {
    const edits = (await saved(dev.page)).filter((e) => e.action.kind === "Edited").map((e) => e.action.text).sort();
    expect(edits).toEqual(["Two from A", "Two from B"]);
  }
  await assertNothingDropped(store, a, b);
});

test("8 offline start", async ({ browser }) => {
  const context = await browser.newContext(); // the service worker is allowed here
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("form.add input")).toBeVisible();
  await addTask(page, "Still here");
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state)).toBe("activated");
  await context.setOffline(true);
  await page.reload();
  await expect(row(page, "Still here")).toBeVisible();
});

test("9 bad token", async ({ browser }, info) => {
  const store = newStore();
  const a = await device(browser, store);
  a.code = `${REPO} wrong-token`;
  expect(await sync(a)).toBe("Sync stopped. Check the pairing code: tap sync.");
  await shoot(a.page, info, "bad-token");
  await addTask(a.page, "Keep me");
  await a.page.reload();
  await expect(row(a.page, "Keep me")).toBeVisible();
  await a.page.locator("p.message").waitFor(); // the sync at start is refused again
  a.code = `${REPO} ${TOKEN}`;
  expect(await sync(a)).toBe("Synced: 0 new, 1 sent.");
  const name = await deviceName(a.page);
  expect([...store.files.keys()]).toEqual([`log/${name}/000001-000001.jsonl`]);
});

test("10 cleared browser", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await addTask(a.page, "Old one");
  await addTask(a.page, "Old two");
  await sync(a);
  const oldName = await deviceName(a.page);
  const before = new Map(store.files);
  expect([...before.keys()]).toEqual([`log/${oldName}/000001-000002.jsonl`]);

  await a.page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("rzero");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  }));
  await a.page.reload();
  expect(await a.page.evaluate(() => localStorage.getItem("rzero.sync"))).not.toBeNull();
  await expect(a.page.locator("li.row")).toHaveCount(2); // the sync at start brought them back
  await addTask(a.page, "New three");
  await sync(a);

  const added = [...store.files.keys()].filter((path) => !before.has(path));
  expect(added).toHaveLength(1);
  expect(added[0]).toMatch(/^log\/dev-[^/]+\/000001-/);
  expect(added[0]?.startsWith(`log/${oldName}/`)).toBe(false);
  for (const [path, text] of before) expect(store.files.get(path)).toBe(text);

  const b = await device(browser, store);
  await sync(b);
  await expect(b.page.locator("li.row")).toHaveCount(3);
  expect(await rows(b.page)).toEqual(await rows(a.page));
});

test("11 typing survives a background push", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await sync(a);
  await addTask(a.page, "Pushed task"); // starts the 3 s push timer
  const input = a.page.locator("form.add input");
  await input.fill("half typed");
  await expect.poll(() => store.files.size, { timeout: 8000 }).toBe(1);
  await expect(input).toHaveValue("half typed");
  await expect(input).toBeFocused();
});

test("12 typing survives a pull", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await sync(a);
  const b = await device(browser, store);
  await sync(b);
  await addTask(b.page, "B task");
  await sync(b);
  const input = a.page.locator("form.add input");
  await input.fill("half typed");
  await a.page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(async () => (await saved(a.page)).some((e) => e.action.text === "B task"), { timeout: 8000 }).toBe(true);
  await expect(input).toHaveValue("half typed");
  await input.press("Enter");
  await expect(row(a.page, "half typed")).toBeVisible();
  await expect(row(a.page, "B task")).toBeVisible();
});

test("13 menu stays open during a background push", async ({ browser }) => {
  const store = newStore();
  const a = await device(browser, store);
  await sync(a);
  await addTask(a.page, "Pushed task");
  await a.page.locator("button.menu").click();
  await expect.poll(() => store.files.size, { timeout: 8000 }).toBe(1);
  const syncWord = a.page.locator(".words").getByRole("button", { name: "sync", exact: true });
  await expect(syncWord).toBeVisible();
  await a.page.evaluate(() => document.querySelector("p.message")?.setAttribute("data-old", "1"));
  await syncWord.click();
  await expect(a.page.locator("p.message:not([data-old])")).toContainText("Synced:");
});
