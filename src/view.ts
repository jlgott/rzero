// Turn a DayView into DOM. Gestures call back with Actions. No rules here; style is CSS.
//   tap the dot = mark   |   tap the text = edit it, with a line of actions
import type { Action, DayView, Row } from "./core.js";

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
};

export type Screen = {
  readonly view: DayView;
  readonly today: string;
  readonly showRetired: boolean;
  readonly tag: string | null; // show only this project; null = all
  readonly message: string;
};

export function render(root: HTMLElement, screen: Screen, h: Handlers): void {
  const readOnly = screen.view.day !== screen.today;
  const body = screen.showRetired ? retiredPage(screen.view.retired, h) : dayPage(screen.view, readOnly, screen.tag, h);
  const page = el("div", "page");
  page.append(header(screen, h), body, footer(screen, h));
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

// ---------- header and footer ----------

function header(screen: Screen, h: Handlers): HTMLElement {
  const bar = el("header");
  const prev = button("‹", "step", h.goPrev);
  const next = button("›", "step", h.goNext);
  next.disabled = screen.view.day >= screen.today;
  const day = button(screen.showRetired ? "Retired" : dayLabel(screen.view.day), "day", h.goToday);
  bar.append(prev, day, next);
  if (screen.tag !== null && !screen.showRetired) {
    bar.append(button(`${screen.tag} ×`, "active-tag", () => h.setTag(null)));
  }
  if (screen.message !== "") bar.append(el("p", "message", screen.message));
  return bar;
}

// One quiet "···"; tapping it shows the three words.
function footer(screen: Screen, h: Handlers): HTMLElement {
  const box = el("footer", "footer");
  const words = el("div", "words");
  words.hidden = true;
  words.append(
    button("Export", "", h.doExport),
    button("Import", "", h.doImport),
    button(screen.showRetired ? "Back" : "Retired", "", h.toggleRetired),
  );
  box.append(button("···", "more", () => { words.hidden = !words.hidden; }), words);
  return box;
}

// ---------- day page ----------

function dayPage(view: DayView, readOnly: boolean, tag: string | null, h: Handlers): HTMLElement {
  const page = el("main");
  const shown = (rows: readonly Row[]) => (tag === null ? rows : rows.filter((r) => r.tag === tag));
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
  return [button(name, "tag", () => h.setTag(name === tag ? null : name))];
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
  text.onclick = () => openEditor(item, row, critical, h);
  item.append(dot, ...tagged, text);
  return item;
}

// ---------- edit a row ----------

// The row becomes a text field, with one quiet line: done · again · critical · retire.
function openEditor(item: HTMLElement, row: Row, critical: boolean, h: Handlers): void {
  const input = el("input", "edit");
  input.value = fullText(row);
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
    ["again", () => {
      if (current() === "") return;
      finish([{ kind: "WorkedOn", task }, { kind: "Added", task: h.newId(), text: current() }]);
    }],
    [critical ? "general" : "critical", () => finish([{ kind: critical ? "MadeGeneral" : "MadeCritical", task }])],
    ["retire", () => finish([{ kind: "Retired", task }])],
  ];
  const actions = el("div", "actions");
  words.forEach(([word, run], i) => {
    if (i > 0) actions.append(" · ");
    const b = button(word, "", run);
    // Act on touch, before iOS Safari blurs the field and re-renders the row.
    b.onpointerdown = (event) => {
      event.preventDefault();
      run();
    };
    actions.append(b);
  });

  input.onblur = () => {
    if (finished) return;
    const text = current();
    const changed = text !== "" && text !== fullText(row);
    finish(changed ? [{ kind: "Edited", task, text }] : []);
  };
  input.onkeydown = (event) => {
    if (event.key === "Enter") input.blur();
    if (event.key === "Escape") finish([]);
  };

  item.replaceChildren(input, actions);
  input.focus();
}

// ---------- retired page ----------

// A filter field; tap a row to restore it.
function retiredPage(rows: readonly Row[], h: Handlers): HTMLElement {
  const page = el("main");
  const filter = el("input", "filter");
  filter.type = "search";
  const list = el("ul");
  for (const row of rows) {
    const item = el("li", "row");
    const restore = el("button", "mark");
    restore.type = "button";
    restore.append(el("span", "tag", row.tag === null ? "" : `[${row.tag}]`), el("span", "text", row.text));
    restore.onclick = () => h.send([{ kind: "Restored", task: row.task }]);
    item.append(restore);
    list.append(item);
  }
  filter.oninput = () => {
    const needle = filter.value.toLowerCase();
    for (const item of Array.from(list.children) as HTMLElement[]) {
      item.hidden = !(item.textContent ?? "").toLowerCase().includes(needle);
    }
  };
  page.append(filter, list);
  return page;
}
