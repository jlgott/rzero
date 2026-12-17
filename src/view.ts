// Turn a DayView into DOM. Buttons call back with Actions. No rules here: all style is CSS.
import type { Action, DayView, Row } from "./core.js";

export type Handlers = {
  readonly send: (actions: readonly Action[]) => void;
  readonly newId: () => string;
  readonly goPrev: () => void;
  readonly goNext: () => void;
  readonly goToday: () => void;
  readonly toggleRetired: () => void;
  readonly doExport: () => void;
  readonly doImport: () => void;
};

export type Screen = {
  readonly view: DayView;
  readonly today: string;
  readonly showRetired: boolean;
  readonly message: string;
};

export function render(root: HTMLElement, screen: Screen, h: Handlers): void {
  const page = screen.showRetired ? retiredPage(screen.view.retired, h) : dayPage(screen, h);
  root.replaceChildren(header(screen, h), page);
}

// ---------- small helpers ----------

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
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

// Ask for some text. Empty or cancelled gives undefined.
function ask(question: string, start = ""): string | undefined {
  const answer = window.prompt(question, start)?.trim();
  return answer === undefined || answer === "" ? undefined : answer;
}

// ---------- header ----------

function header(screen: Screen, h: Handlers): HTMLElement {
  const bar = el("header");
  const nav = el("div", "nav");
  const prev = button("‹", "step", h.goPrev);
  const next = button("›", "step", h.goNext);
  next.disabled = screen.view.day >= screen.today;
  const label = screen.showRetired ? "Retired" : dayLabel(screen.view.day);
  nav.append(prev, el("span", "day", label), next);
  if (!screen.showRetired && screen.view.day !== screen.today) nav.append(button("today", "small", h.goToday));
  prev.disabled = screen.showRetired;
  next.disabled = next.disabled || screen.showRetired;

  const tools = el("div", "tools");
  tools.append(
    button("Export", "small", h.doExport),
    button("Import", "small", h.doImport),
    button(screen.showRetired ? "Back" : "Retired", "small", h.toggleRetired),
  );
  bar.append(nav, tools);
  if (screen.message !== "") bar.append(el("p", "message", screen.message));
  return bar;
}

// ---------- day page ----------

function dayPage(screen: Screen, h: Handlers): HTMLElement {
  const readOnly = screen.view.day !== screen.today;
  const page = el("main");
  if (readOnly) page.append(el("p", "hint", "Earlier day: read only."));
  else page.append(el("p", "hint", "Execute marked tasks bottom to top."));
  page.append(
    section("Critical", screen.view.critical, true, readOnly, h),
    section("General", screen.view.general, false, readOnly, h),
  );
  return page;
}

function section(title: string, rows: readonly Row[], critical: boolean, readOnly: boolean, h: Handlers): HTMLElement {
  const box = el("section", critical ? "critical" : "general");
  box.append(el("h2", "", title));
  const list = el("ul");
  rows.forEach((row, i) => list.append(rowItem(rows, i, critical, readOnly, h)));
  box.append(list);
  if (!readOnly) box.append(addBox(critical, h));
  return box;
}

function addBox(critical: boolean, h: Handlers): HTMLElement {
  const form = el("form", critical ? "add small-add" : "add");
  const input = el("input");
  input.placeholder = critical ? "Add critical task" : "Add task";
  form.append(input, el("button", "", "Add"));
  form.onsubmit = (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (text === "") return;
    const task = h.newId();
    const add: Action = { kind: "Added", task, text };
    h.send(critical ? [add, { kind: "MadeCritical", task }] : [add]);
  };
  return form;
}

function rowItem(rows: readonly Row[], i: number, critical: boolean, readOnly: boolean, h: Handlers): HTMLElement {
  const row = rows[i] as Row;
  const cls = ["row", row.status, row.depth === 1 ? "sub" : "", row.marked ? "marked" : ""];
  const item = el("li", cls.join(" "));
  const dot = el("span", "dot", row.marked ? "●" : "");
  const live = row.status === "open" && !readOnly;
  if (!live) {
    item.append(dot, el("span", "text", row.text));
    return item;
  }
  const flip: Action = { kind: row.marked ? "Unmarked" : "Marked", task: row.task };
  const text = button(row.text, "text", () => h.send([flip]));
  text.prepend(dot);
  item.append(text, menu(rows, i, critical, h));
  return item;
}

// ---------- row actions ----------

// The open subtasks right below row i.
function openSubtasks(rows: readonly Row[], i: number): readonly Row[] {
  const found: Row[] = [];
  for (const r of rows.slice(i + 1)) {
    if (r.depth === 0) break;
    if (r.status === "open") found.push(r);
  }
  return found;
}

function menu(rows: readonly Row[], i: number, critical: boolean, h: Handlers): HTMLElement {
  const row = rows[i] as Row;
  const task = row.task;
  const box = el("details", "menu");
  box.append(el("summary", "", "⋯"));
  const actions = el("div", "actions");
  const one = (label: string, action: Action) => button(label, "", () => h.send([action]));

  actions.append(
    one("Done", { kind: "Completed", task }),
    button("Worked on", "", () => workedOn(row, openSubtasks(rows, i), h)),
  );
  if (row.depth === 0) {
    actions.append(critical ? one("General", { kind: "MadeGeneral", task }) : one("Critical", { kind: "MadeCritical", task }));
  }
  actions.append(button("Edit", "", () => {
    const text = ask("Edit task", row.text);
    if (text !== undefined) h.send([{ kind: "Edited", task, text }]);
  }));
  if (row.depth === 0) {
    actions.append(button("Add subtask", "", () => {
      const text = ask("New subtask");
      if (text !== undefined) h.send([{ kind: "Added", task: h.newId(), text, parent: task }]);
    }));
  }
  actions.append(one("Retire", { kind: "Retired", task }));
  box.append(actions);
  return box;
}

// Partial progress: mark the original worked on, add the remaining work at the bottom,
// and re-add the still-open subtasks under it.
function workedOn(row: Row, subtasks: readonly Row[], h: Handlers): void {
  const text = ask("What work remains?", row.text);
  if (text === undefined) return;
  const next = h.newId();
  const again: readonly Action[] = subtasks.map((s) => ({
    kind: "Added", task: h.newId(), text: s.text, parent: next,
  }));
  h.send([{ kind: "WorkedOn", task: row.task }, { kind: "Added", task: next, text }, ...again]);
}

// ---------- retired page ----------

function retiredPage(rows: readonly Row[], h: Handlers): HTMLElement {
  const page = el("main");
  const filter = el("input", "filter");
  filter.type = "search";
  filter.placeholder = "Search retired tasks";
  const list = el("ul");
  for (const row of rows) {
    const item = el("li", "row");
    item.append(el("span", "text", row.text), button("Restore", "small", () => h.send([{ kind: "Restored", task: row.task }])));
    list.append(item);
  }
  filter.oninput = () => {
    const needle = filter.value.toLowerCase();
    for (const item of Array.from(list.children) as HTMLElement[]) {
      item.hidden = !(item.textContent ?? "").toLowerCase().includes(needle);
    }
  };
  page.append(filter, list);
  if (rows.length === 0) page.append(el("p", "hint", "Nothing retired."));
  return page;
}
