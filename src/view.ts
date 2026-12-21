// Turn a DayView into DOM. Gestures call back with Actions. No rules here; style is CSS.
//   tap the dot = mark   |   tap the text = unfold the row (words, no keyboard)   |   tap it again = edit
import type { Action, DayView, RetiredRow, Row } from "./core.js";

export type Handlers = {
  readonly send: (actions: readonly Action[]) => void;
  readonly redraw: () => void;
  readonly newId: () => string;
  readonly goPrev: () => void;
  readonly goNext: () => void;
  readonly goToday: () => void;
  readonly setTag: (tag: string | null) => void;
  readonly toggleRetired: () => void;
  readonly doExport: () => void;
  readonly doImport: () => void;
  readonly doSync: () => void;
};

export type Screen = {
  readonly view: DayView;
  readonly today: string;
  readonly showRetired: boolean;
  readonly tag: string | null; // show only this project; null = all
  readonly message: string;
};

// The one unfolded row (its task id), or null. Local to the view; every render from main folds it.
let unfolded: string | null = null;
let last: { readonly root: HTMLElement; readonly screen: Screen; readonly h: Handlers } | null = null;

export function render(root: HTMLElement, screen: Screen, h: Handlers): void {
  unfolded = null;
  last = { root, screen, h };
  draw(root, screen, h);
}

// Is the user in the middle of something a redraw would destroy? A text field has focus, a row is unfolded, or the menu is open.
export function busy(): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return true;
  const words = document.querySelector(".words");
  return unfolded !== null || (words instanceof HTMLElement && !words.hidden);
}

// Tapping anywhere outside a row folds the unfolded row. An edit in progress is saved by its own blur.
document.addEventListener("pointerdown", (event) => {
  const inRow = event.target instanceof Element && event.target.closest("li.row") !== null;
  if (unfolded === null || inRow || last === null) return;
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement && active.classList.contains("edit")) active.blur(); // its onblur saves the edit first
  unfolded = null;
  draw(last.root, last.screen, last.h);
}, true); // capture phase: check before any handler changes the DOM

function unfold(task: string): void {
  if (last === null) return;
  unfolded = task;
  const y = window.scrollY;
  draw(last.root, last.screen, last.h);
  window.scrollTo(0, y);
}

function draw(root: HTMLElement, screen: Screen, h: Handlers): void {
  const readOnly = screen.view.day !== screen.today;
  const body = screen.showRetired ? retiredPage(screen.view.retired, h) : dayPage(screen.view, readOnly, screen.tag, h);
  const page = el("div", "page");
  page.append(header(screen, h), body);
  root.replaceChildren(page);
}

// ---------- helpers ----------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", cls, label);
  b.type = "button";
  b.onclick = onClick;
  return b;
}

function dayLabel(day: string): string {
  const date = new Date(`${day}T12:00:00`);
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

// The row's full text, tag included: "Xmas: text" ("[My Xmas] text" if the tag has a space).
function fullText(row: Row): string {
  if (row.tag === null) return row.text;
  return /\s/.test(row.tag) ? `[${row.tag}] ${row.text}` : `${row.tag}: ${row.text}`;
}

// ---------- header ----------

// The day, with ‹ ›. On the Retired screen: ‹ Retired, both go back to today.
// The small ○ at the top right shows or hides a quiet line of words.
function header(screen: Screen, h: Handlers): HTMLElement {
  const bar = el("header");
  const words = menuWords(h);
  const menu = button("○", "menu", () => { words.hidden = !words.hidden; });
  menu.setAttribute("aria-label", "Menu");
  if (screen.showRetired) {
    bar.append(button("‹", "step", h.goToday), button("Retired", "day", h.goToday));
  } else {
    const next = button("›", "step", h.goNext);
    next.disabled = screen.view.day >= screen.today;
    bar.append(button("‹", "step", h.goPrev), button(dayLabel(screen.view.day), "day", h.goToday), next);
  }
  bar.append(menu, words);
  if (screen.tag !== null && !screen.showRetired) {
    bar.append(button(`${screen.tag} ×`, "active-tag", () => h.setTag(null)));
  }
  if (screen.message !== "") bar.append(el("p", "message", screen.message));
  return bar;
}

// retired · export · import · sync
function menuWords(h: Handlers): HTMLElement {
  const words = el("div", "words");
  words.hidden = true;
  const list: [string, () => void][] = [["retired", h.toggleRetired], ["export", h.doExport], ["import", h.doImport], ["sync", h.doSync]];
  list.forEach(([word, run], i) => {
    if (i > 0) words.append(" · ");
    words.append(button(word, "", run));
  });
  return words;
}

// ---------- day page ----------

function dayPage(view: DayView, readOnly: boolean, tag: string | null, h: Handlers): HTMLElement {
  const page = el("main");
  const shown = (rows: readonly Row[]) => (tag === null ? rows : rows.filter((r) => r.tag !== null && r.tag.toLowerCase() === tag.toLowerCase()));
  const critical = shown(view.critical);
  if (critical.length > 0) page.append(section("Critical", critical, true, readOnly, tag, h));
  page.append(section("General", shown(view.general), false, readOnly, tag, h));
  if (!readOnly) page.append(addLine(h));
  return page;
}

function section(title: string, rows: readonly Row[], critical: boolean, readOnly: boolean, tag: string | null, h: Handlers): HTMLElement {
  const box = el("section", critical ? "section critical" : "section general");
  box.append(el("h2", "", title));
  const list = el("ul");
  for (const row of rows) list.append(rowItem(row, critical, readOnly, tag, h));
  box.append(list);
  return box;
}

// The empty last line. Enter adds. "! " at the start makes it critical.
function addLine(h: Handlers): HTMLElement {
  const form = el("form", "add");
  const input = el("input");
  input.enterKeyHint = "done";
  input.autocomplete = "off";
  form.append(input);
  form.onsubmit = (event) => {
    event.preventDefault();
    const raw = input.value.trim();
    const critical = raw.startsWith("! ");
    const text = critical ? raw.slice(2).trim() : raw;
    if (text === "") return;
    input.value = ""; // so a fast second Enter finds it empty and adds nothing
    const task = h.newId();
    const added: Action = { kind: "Added", task, text };
    h.send(critical ? [added, { kind: "MadeCritical", task }] : [added]);
  };
  return form;
}

// The tag of a row is its own small button: tap = show only that project, or all again.
function tagButton(row: Row, tag: string | null, h: Handlers): HTMLElement[] {
  if (row.tag === null) return [];
  const name = row.tag;
  const active = tag !== null && name.toLowerCase() === tag.toLowerCase();
  return [button(name, "tag", () => h.setTag(active ? null : name))];
}

function rowItem(row: Row, critical: boolean, readOnly: boolean, tag: string | null, h: Handlers): HTMLElement {
  const cls = ["row", row.status, row.marked ? "marked" : ""].join(" ").trim();
  const item = el("li", cls);
  const label = el("span", "text", row.text);
  const tagged = tagButton(row, tag, h);
  if (readOnly) {
    item.append(...tagged, label);
    return item;
  }
  if (row.status !== "open") {
    const reopen = el("button", "mark");
    reopen.type = "button";
    reopen.append(label);
    reopen.onclick = () => h.send([{ kind: "Undone", task: row.task }]);
    item.append(...tagged, reopen);
    return item;
  }
  const dot = el("button", "dot");
  dot.type = "button";
  dot.setAttribute("aria-label", row.marked ? "Unmark" : "Mark");
  dot.onclick = () => h.send([{ kind: row.marked ? "Unmarked" : "Marked", task: row.task }]);
  const text = el("button", "mark");
  text.type = "button";
  text.append(label);
  if (unfolded !== row.task) {
    text.onclick = () => unfold(row.task);
    item.append(dot, ...tagged, text);
    return item;
  }
  item.classList.add("unfolded");
  const full = el("button", "full", row.text);
  full.type = "button";
  full.onclick = () => openEditor(item, row, critical, h, false);
  const task = row.task;
  const words: [string, () => void][] = [
    ["done", () => h.send([{ kind: "Completed", task }])],
    ["again", () => openEditor(item, row, critical, h, true)],
    [critical ? "general" : "critical", () => h.send([{ kind: critical ? "MadeGeneral" : "MadeCritical", task }])],
    ["retire", () => h.send([{ kind: "Retired", task }])],
  ];
  const body = el("div", "unfold");
  const line = el("div", "actions");
  words.forEach(([word, run], i) => {
    if (i > 0) line.append(" · ");
    line.append(button(word, "", run)); // plain click: iOS opens the keyboard for focus() inside a click
  });
  body.append(full, line);
  item.append(dot, ...tagged, body);
  return item;
}

// done · again · critical · retire. Acts on pointerdown (before iOS blurs a field and redraws),
// and on click for keyboards; the click that follows a pointerdown is ignored, so it fires once.
function wordsLine(words: readonly (readonly [string, () => void])[]): HTMLElement {
  const line = el("div", "actions");
  words.forEach(([word, run], i) => {
    if (i > 0) line.append(" · ");
    const b = button(word, "", run);
    let touched = false;
    b.onpointerdown = (event) => {
      event.preventDefault();
      touched = true;
      run();
    };
    b.onclick = () => {
      if (touched) touched = false;
      else run();
    };
    line.append(b);
  });
  return line;
}

// ---------- edit a row ----------

// The row becomes a text field. Edit: with one quiet line, done · again · critical · retire.
// Again: just the field; Enter sends WorkedOn + the new text; Escape or blur folds back.
function openEditor(item: HTMLElement, row: Row, critical: boolean, h: Handlers, again: boolean): void {
  const input = el("textarea", "edit");
  input.rows = 1;
  input.value = fullText(row);
  const grow = () => {
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  };
  input.oninput = grow;
  let finished = false; // set once an action or the edit is sent, so blur does nothing more

  const finish = (actions: readonly Action[]) => {
    if (finished) return;
    finished = true;
    if (actions.length > 0) h.send(actions);
    else h.redraw();
  };
  const current = () => input.value.trim();
  const task = row.task;

  const words: [string, () => void][] = [
    ["done", () => finish([{ kind: "Completed", task }])],
    ["again", () => rewrite()],
    [critical ? "general" : "critical", () => finish([{ kind: critical ? "MadeGeneral" : "MadeCritical", task }])],
    ["retire", () => finish([{ kind: "Retired", task }])],
  ];
  const rewrite = () => {
    if (current() === "") return;
    finish([{ kind: "WorkedOn", task }, { kind: "Added", task: h.newId(), text: current() }]);
  };
  input.onblur = () => {
    if (finished) return;
    if (again) return finish([]);
    const text = current();
    const changed = text !== "" && text !== fullText(row);
    finish(changed ? [{ kind: "Edited", task, text }] : []);
  };
  input.onkeydown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (again) rewrite();
      else input.blur();
    }
    if (event.key === "Escape") finish([]);
  };

  item.replaceChildren(...(again ? [input] : [input, wordsLine(words)]));
  input.focus();
  grow();
}

// ---------- retired page ----------

const recentCount = 10;

function shortDate(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// Newest first. No filter: the 10 most recent. A filter searches all. Tap a line = restore.
function retiredPage(rows: readonly RetiredRow[], h: Handlers): HTMLElement {
  const page = el("main");
  const filter = el("input", "filter");
  filter.type = "search";
  filter.placeholder = "search";
  filter.autocomplete = "off";
  const list = el("ul");
  const fill = () => {
    const needle = filter.value.trim().toLowerCase();
    const found = needle === ""
      ? rows.slice(0, recentCount)
      : rows.filter((r) => fullText(r).toLowerCase().includes(needle));
    list.replaceChildren(...found.map((row) => retiredItem(row, h)));
  };
  filter.oninput = fill;
  fill();
  page.append(filter, list);
  return page;
}

function retiredItem(row: RetiredRow, h: Handlers): HTMLElement {
  const item = el("li", "row retired");
  const restore = el("button", "mark");
  restore.type = "button";
  restore.append(el("span", "tag", row.tag ?? ""), el("span", "text", row.text), el("span", "when", shortDate(row.retiredOn)));
  restore.onclick = () => h.send([{ kind: "Restored", task: row.task }]);
  item.append(restore);
  return item;
}
