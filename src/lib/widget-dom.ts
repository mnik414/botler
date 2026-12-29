"use client";

// Same-page DOM adapter used by the widget when it is rendered directly on the
// page (marketing site / `/?embed=1` preview / dashboards) instead of inside
// the cross-origin host iframe. The host-site loader implements the same
// declarative action contract in vanilla JS for embedded widgets.

import {
  ASSISTANT_LIMITS,
  isSelectorValid,
  type AssistantActionPlan,
  type AssistantActionStep,
  type AssistantDomSnapshot,
  type AssistantStepResult,
} from "@/lib/assistant-protocol";

const EXCLUDED_SELECTOR =
  "script,style,noscript,template,svg,canvas,img,video,audio,iframe,object,embed,map,area,[aria-hidden='true'],[data-assistant-ignore],[data-botler-widget],#ai-receptionist-host";
const SENSITIVE_INPUT_TYPES = new Set(["password", "file", "hidden"]);
const INTERACTIVE_TAGS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY"]);
const STRUCTURAL_TAGS = new Set([
  "MAIN", "SECTION", "ARTICLE", "HEADER", "FOOTER", "ASIDE", "NAV", "DIALOG", "FORM", "FIELDSET",
  "LEGEND", "LABEL", "UL", "OL", "LI", "DL", "DT", "DD", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH",
]);
const CONTROL_SELECTOR =
  "button, a[href], input, select, textarea, [role='button'], [role='tab'], [role='link'], [role='menuitem'], [role='switch'], [role='checkbox'], [role='radio'], [role='option'], [contenteditable='true'], [tabindex]:not([tabindex='-1'])";
const ATTR_NAMES = [
  "id", "name", "type", "role", "placeholder", "title", "aria-label", "aria-selected", "aria-expanded",
  "aria-pressed", "aria-checked", "aria-current", "aria-controls", "aria-disabled", "disabled",
  "readonly", "required", "multiple", "open", "contenteditable",
];
const DANGEROUS_TAGS = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "LINK", "META", "BASE", "FORM", "SVG", "MATH", "TEMPLATE"]);
const UNSAFE_URL_RE = /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/i;

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function intersectsViewport(rect: DOMRect, width: number, height: number): boolean {
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < height && rect.right > 0 && rect.left < width;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, "&quot;");
}

function isSensitiveInput(el: Element): boolean {
  return el instanceof HTMLInputElement && SENSITIVE_INPUT_TYPES.has(el.type.toLowerCase());
}

function isExcluded(el: Element): boolean {
  return Boolean(el.closest(EXCLUDED_SELECTOR));
}

function isHiddenByStyle(el: Element): boolean {
  const style = window.getComputedStyle(el);
  return style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || Number(style.opacity) === 0;
}

function isElementVisible(el: Element | null | undefined): boolean {
  if (!el || !el.isConnected || !(el instanceof Element)) return false;
  if (isExcluded(el) || isSensitiveInput(el)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || Number(style.opacity) === 0) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function readElementText(el: Element | null | undefined): string {
  if (!el) return "";
  if (el instanceof HTMLInputElement) {
    if (SENSITIVE_INPUT_TYPES.has(el.type.toLowerCase())) return "";
    return normalize(el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("title") || "");
  }
  if (el instanceof HTMLTextAreaElement) return normalize(el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "");
  if (el instanceof HTMLSelectElement) return normalize(el.selectedOptions?.[0]?.textContent ?? el.value);
  return normalize((el instanceof HTMLElement ? el.innerText || el.textContent : el.textContent) ?? "");
}

function buildAttrs(el: Element, tag: string, includeValue = true): string {
  const attrs: string[] = [];
  const seen = new Set<string>();
  const push = (name: string, value: string) => {
    if (!value) return;
    const safeName = name.toLowerCase();
    if (seen.has(safeName)) return;
    seen.add(safeName);
    attrs.push(`${safeName}="${escapeAttr(truncate(normalize(value), 200))}"`);
  };
  for (const name of ATTR_NAMES) {
    const value = el.getAttribute(name);
    if (value !== null) {
      if (name === "type" && tag !== "input" && tag !== "button") continue;
      if (name === "contenteditable" && value === "false") continue;
      push(name, value || (["disabled", "readonly", "required", "multiple", "open"].includes(name) ? name : ""));
    }
  }
  if (tag === "input") {
    const input = el as HTMLInputElement;
    const type = input.type.toLowerCase();
    if (type === "checkbox" || type === "radio") {
      if (input.checked) push("checked", "checked");
    } else if (includeValue && type !== "file" && type !== "password" && type !== "hidden" && input.value) {
      push("value", input.value);
    }
  }
  if (tag === "button" && includeValue) {
    const value = (el as HTMLButtonElement).value;
    if (value) push("value", value);
  }
  if (INTERACTIVE_TAGS.has(tag.toUpperCase()) || el.hasAttribute("role") || el.hasAttribute("contenteditable") || el.hasAttribute("id")) {
    const cls = normalize(el.getAttribute("class") ?? "");
    if (cls) push("class", truncate(cls, 100));
  }
  return attrs.join(" ");
}

function serializeSelect(el: HTMLSelectElement, tag: string): string {
  const attrs = buildAttrs(el, tag);
  const options: string[] = [];
  const selected = el.selectedOptions?.[0];
  for (const option of Array.from(el.options).slice(0, 40)) {
    const value = option.value ? ` value="${escapeAttr(truncate(normalize(option.value), 80))}"` : "";
    const isSelected = selected === option || option.selected;
    options.push(`<option${value}${isSelected ? " selected" : ""}>${escapeHtml(truncate(normalize(option.textContent ?? ""), 80))}</option>`);
  }
  return `<select${attrs ? ` ${attrs}` : ""}>${options.join("")}</select>`;
}

function serializeVisibleHtml(maxChars: number): { html: string; truncated: boolean } {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const parts: string[] = [];
  const state = { used: 0, stopped: false, truncated: false, visited: 0 };

  const append = (html: string): boolean => {
    if (!html) return true;
    if (state.used + html.length > maxChars) {
      state.stopped = true;
      state.truncated = true;
      return false;
    }
    parts.push(html);
    state.used += html.length;
    return true;
  };

  const walk = (el: Element, depth: number): string => {
    if (state.stopped) return "";
    if (depth > 22) {
      state.truncated = true;
      return "";
    }
    state.visited += 1;
    if (state.visited > 4000) {
      state.stopped = true;
      state.truncated = true;
      return "";
    }
    if (isExcluded(el) || isSensitiveInput(el) || isHiddenByStyle(el)) return "";
    const tag = el.tagName.toLowerCase();
    const rect = el.getBoundingClientRect();
    const inViewport = rect.width > 0 && rect.height > 0 && intersectsViewport(rect, width, height);
    if (!inViewport && window.getComputedStyle(el).display !== "contents") return "";
    if (tag === "select") return serializeSelect(el as HTMLSelectElement, tag);
    if (tag === "textarea") {
      const textarea = el as HTMLTextAreaElement;
      const attrs = buildAttrs(el, tag, false);
      return `<textarea${attrs ? ` ${attrs}` : ""}>${escapeHtml(truncate(normalize(textarea.value), 600))}</textarea>`;
    }
    if (tag === "input") {
      const attrs = buildAttrs(el, tag);
      return `<input${attrs ? ` ${attrs}` : ""}>`;
    }
    if (tag === "br") return "<br>";
    if (tag === "option" || tag === "optgroup") return "";
    const children: string[] = [];
    for (const child of Array.from(el.children)) {
      const childHtml = walk(child, depth + 1);
      if (childHtml) children.push(childHtml);
      if (state.stopped) break;
    }
    let text = "";
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const clean = normalize(node.nodeValue ?? "");
      if (!clean) continue;
      try {
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = Array.from(range.getClientRects());
        range.detach?.();
        if (!rects.some((r) => intersectsViewport(r, width, height))) continue;
      } catch {
        /* keep text if range measurement fails */
      }
      text = text ? `${text} ${clean}` : clean;
    }
    const inner = [truncate(text, 700), ...children].filter(Boolean).join(" ").trim();
    if (!inner) return "";
    const attrs = buildAttrs(el, tag);
    const special = STRUCTURAL_TAGS.has(el.tagName) || INTERACTIVE_TAGS.has(el.tagName) || Boolean(attrs);
    if (!special) return inner;
    return `<${tag}${attrs ? ` ${attrs}` : ""}>${inner}</${tag}>`;
  };

  for (const child of Array.from(document.body.children)) {
    const html = walk(child, 0);
    if (html && !append(html)) break;
    if (state.stopped) break;
  }
  return { html: parts.join(" ").trim(), truncated: state.truncated };
}

function describeControl(el: Element, width: number, height: number, visibleOnly = true): string | null {
  if (isExcluded(el) || isSensitiveInput(el) || isHiddenByStyle(el)) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  if (visibleOnly && !intersectsViewport(rect, width, height)) return null;
  const tag = el.tagName.toLowerCase();
  if (tag === "input") {
    const input = el as HTMLInputElement;
    const type = input.type.toLowerCase();
    if (SENSITIVE_INPUT_TYPES.has(type)) return null;
    if (type === "checkbox" || type === "radio") {
      const attrs = buildAttrs(el, tag);
      const label = input.getAttribute("aria-label") || input.labels?.[0]?.textContent || input.value || "";
      return `<input${attrs ? ` ${attrs}` : ""}>${label ? ` ${escapeHtml(truncate(normalize(label), 100))}` : ""}`;
    }
    const attrs = buildAttrs(el, tag);
    return `<input${attrs ? ` ${attrs}` : ""}>`;
  }
  if (tag === "select") return serializeSelect(el as HTMLSelectElement, tag);
  if (tag === "textarea") {
    const textarea = el as HTMLTextAreaElement;
    const attrs = buildAttrs(el, tag, false);
    return `<textarea${attrs ? ` ${attrs}` : ""}>${escapeHtml(truncate(normalize(textarea.value), 160))}</textarea>`;
  }
  const attrs = buildAttrs(el, tag, false);
  const text = normalize(el instanceof HTMLElement ? el.innerText || el.textContent || "" : el.textContent || "");
  const inViewport = intersectsViewport(rect, width, height);
  const offscreen = !visibleOnly && !inViewport ? " [offscreen]" : "";
  return `<${tag}${attrs ? ` ${attrs}` : ""}>${escapeHtml(truncate(text, 140))}</${tag}>${offscreen}`;
}

function describeScrollables(visibleOnly = true): string[] {
  const out: string[] = [];
  const all = Array.from(document.body.querySelectorAll("*"));
  for (const el of all) {
    if (out.length >= ASSISTANT_LIMITS.maxScrollables) break;
    if (!(el instanceof HTMLElement)) continue;
    if (isExcluded(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (["input", "textarea", "select", "option", "html", "body"].includes(tag)) continue;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (visibleOnly && !intersectsViewport(rect, window.innerWidth, window.innerHeight)) continue;
    const scrollsY = el.scrollHeight > el.clientHeight + 4 && /(auto|scroll|overlay)/.test(style.overflowY);
    const scrollsX = el.scrollWidth > el.clientWidth + 4 && /(auto|scroll|overlay)/.test(style.overflowX);
    if (!scrollsY && !scrollsX) continue;
    const attrs = buildAttrs(el, tag, false);
    const text = truncate(normalize((el.innerText || el.textContent || "").slice(0, 120)), 80);
    const position = `scrollTop=${Math.round(el.scrollTop)} maxTop=${Math.max(0, Math.round(el.scrollHeight - el.clientHeight))} scrollLeft=${Math.round(el.scrollLeft)} maxLeft=${Math.max(0, Math.round(el.scrollWidth - el.clientWidth))} clientHeight=${Math.round(el.clientHeight)}`;
    out.push(`<${tag}${attrs ? ` ${attrs}` : ""}> ${position}${text ? ` text="${escapeAttr(text)}"` : ""}`);
  }
  return out;
}

export function captureVisibleScreenText(maxChars = 6000): string {
  if (typeof window === "undefined" || typeof document === "undefined" || !document.body) return "";
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (width <= 0 || height <= 0) return "";
  const lines: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  const push = (text: string) => {
    const clean = normalize(text);
    if (!clean || seen.has(clean)) return;
    if (total + clean.length + 1 > maxChars) return;
    seen.add(clean);
    lines.push(clean);
    total += clean.length + 1;
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const value = normalize(node.nodeValue ?? "");
      if (!value) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent || isExcluded(parent)) return NodeFilter.FILTER_REJECT;
      // contenteditable regions are skipped from text capture (they are form controls).
      if (parent.closest("[contenteditable='true']")) return NodeFilter.FILTER_REJECT;
      if (isHiddenByStyle(parent)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    try {
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects());
      range.detach?.();
      if (!rects.some((rect) => intersectsViewport(rect, width, height))) continue;
    } catch {
      continue;
    }
    push(node.nodeValue ?? "");
    if (total >= maxChars) break;
  }
  if (total < maxChars) {
    const fields = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select"));
    for (const field of fields) {
      if (total >= maxChars) break;
      if (isExcluded(field)) continue;
      if (field instanceof HTMLInputElement) {
        const type = field.type.toLowerCase();
        if (["password", "hidden", "file", "checkbox", "radio", "submit", "button", "image"].includes(type)) continue;
        if (!field.value.trim()) continue;
      } else if (!field.value.trim()) continue;
      const rect = field.getBoundingClientRect();
      if (!intersectsViewport(rect, width, height)) continue;
      if (isHiddenByStyle(field)) continue;
      const label = field.getAttribute("aria-label") || field.getAttribute("placeholder") || field.name || field.id || "field";
      const value = field instanceof HTMLSelectElement ? field.selectedOptions[0]?.textContent ?? field.value : field.value;
      push(`Form field (${normalize(label)}): ${value}`);
    }
  }
  return lines.join("\n").trim();
}

export function captureDomSnapshot(opts: { maxHtmlChars?: number; maxTextChars?: number; visibleOnly?: boolean } = {}): AssistantDomSnapshot {
  if (typeof window === "undefined" || typeof document === "undefined" || !document.body) {
    return {
      title: "",
      url: "",
      viewport: { width: 0, height: 0, scrollX: 0, scrollY: 0, pageHeight: 0 },
      scrollables: [],
      visibleHtml: "",
      controls: [],
      text: "",
      truncated: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const visibleOnly = opts.visibleOnly !== false;
  const maxHtml = Math.max(4000, Math.min(20000, opts.maxHtmlChars ?? 8000));
  const maxText = Math.max(1000, Math.min(12000, opts.maxTextChars ?? 3000));
  const { html, truncated } = serializeVisibleHtml(maxHtml);
  const controls: string[] = [];
  const seen = new Set<Element>();
  for (const el of Array.from(document.querySelectorAll(CONTROL_SELECTOR))) {
    if (controls.length >= ASSISTANT_LIMITS.maxControls) break;
    if (seen.has(el)) continue;
    seen.add(el);
    const desc = describeControl(el, width, height, visibleOnly);
    if (desc) controls.push(desc);
  }
  const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
  const scrollLeft = window.scrollX || document.documentElement.scrollLeft || 0;
  const pageHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, document.scrollingElement?.scrollHeight ?? 0);
  let href = "";
  try {
    href = window.location.href.slice(0, 500);
  } catch {
    /* ignore */
  }
  return {
    title: document.title || "",
    url: href,
    viewport: {
      width,
      height,
      scrollX: Math.round(scrollLeft),
      scrollY: Math.round(scrollTop),
      pageHeight: Math.round(pageHeight),
    },
    scrollables: describeScrollables(visibleOnly),
    visibleHtml: html.slice(0, maxHtml),
    controls,
    text: captureVisibleScreenText(maxText),
    truncated,
  };
}

// ── Declarative action execution (same-page adapter) ────────────────────────

const RESTORE_SKIP_SELECTOR = "[data-assistant-ignore],[data-botler-widget]";

type SnapshotControl =
  | { el: HTMLInputElement; kind: "checkbox" | "radio"; checked: boolean }
  | { el: HTMLInputElement | HTMLTextAreaElement; kind: "text"; value: string }
  | { el: HTMLSelectElement; kind: "select"; value: string; selectedIndex: number }
  | { el: HTMLElement; kind: "contenteditable"; value: string };

type BeforeState = {
  windowScroll: { x: number; y: number };
  activeTab: HTMLElement | null;
  scrollables: { el: Element; top: number; left: number }[];
  controls: SnapshotControl[];
};

function captureBeforeState(): BeforeState {
  const controls: SnapshotControl[] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("input, textarea, select, [contenteditable='true']"))) {
    if (el.closest(RESTORE_SKIP_SELECTOR)) continue;
    if (el instanceof HTMLInputElement) {
      const type = el.type.toLowerCase();
      if (SENSITIVE_INPUT_TYPES.has(type) || type === "submit" || type === "button" || type === "reset" || type === "image") continue;
      if (type === "checkbox" || type === "radio") controls.push({ el, kind: type, checked: el.checked });
      else controls.push({ el, kind: "text", value: el.value });
    } else if (el instanceof HTMLTextAreaElement) {
      controls.push({ el, kind: "text", value: el.value });
    } else if (el instanceof HTMLSelectElement) {
      controls.push({ el, kind: "select", value: el.value, selectedIndex: el.selectedIndex });
    } else if (el.isContentEditable) {
      controls.push({ el, kind: "contenteditable", value: el.textContent ?? "" });
    }
  }
  const scrollables: BeforeState["scrollables"] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("*"))) {
    if (scrollables.length >= 250) break;
    if (el === document.body || el === document.documentElement) continue;
    if (el.closest(RESTORE_SKIP_SELECTOR)) continue;
    if (el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4 || el.scrollTop !== 0 || el.scrollLeft !== 0) {
      scrollables.push({ el, top: el.scrollTop, left: el.scrollLeft });
    }
  }
  const activeTab = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]:not([data-assistant-ignore])');
  return {
    windowScroll: { x: window.scrollX, y: window.scrollY },
    activeTab,
    scrollables,
    controls,
  };
}

function nativeSetValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function restoreBeforeState(state: BeforeState) {
  if (state.activeTab && state.activeTab.isConnected && state.activeTab.getAttribute("aria-selected") !== "true") {
    try {
      state.activeTab.click();
    } catch {
      /* best effort */
    }
  }
  window.scrollTo(state.windowScroll.x, state.windowScroll.y);
  for (const item of state.scrollables) {
    if (!item.el.isConnected) continue;
    item.el.scrollTop = item.top;
    item.el.scrollLeft = item.left;
  }
  for (const ctrl of state.controls) {
    if (!ctrl.el.isConnected) continue;
    try {
      if (ctrl.kind === "checkbox" || ctrl.kind === "radio") {
        if (ctrl.el.checked !== ctrl.checked) {
          if (ctrl.el.disabled) continue;
          ctrl.el.checked = ctrl.checked;
          ctrl.el.dispatchEvent(new Event("input", { bubbles: true }));
          ctrl.el.dispatchEvent(new Event("change", { bubbles: true }));
        }
      } else if (ctrl.kind === "select") {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
        if (setter) setter.call(ctrl.el, ctrl.value);
        else ctrl.el.value = ctrl.value;
        ctrl.el.selectedIndex = ctrl.selectedIndex;
        ctrl.el.dispatchEvent(new Event("input", { bubbles: true }));
        ctrl.el.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (ctrl.kind === "contenteditable") {
        if ((ctrl.el.textContent ?? "") !== ctrl.value) {
          ctrl.el.textContent = ctrl.value;
          ctrl.el.dispatchEvent(new Event("input", { bubbles: true }));
          ctrl.el.dispatchEvent(new Event("change", { bubbles: true }));
        }
      } else if (ctrl.kind === "text" && ctrl.el.value !== ctrl.value) {
        nativeSetValue(ctrl.el, ctrl.value);
      }
    } catch {
      /* best effort */
    }
  }
}

function sanitizeHtmlFragment(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.parentNode?.removeChild(child);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      if (DANGEROUS_TAGS.has(el.tagName.toUpperCase())) {
        el.parentNode?.removeChild(el);
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value || "";
        if (name.startsWith("on") || name === "srcdoc" || name === "srcset" || name === "src" || name === "xlink:href" || name === "formaction" || name === "action") {
          el.removeAttribute(attr.name);
          continue;
        }
        if (name === "href" && UNSAFE_URL_RE.test(value)) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (name === "style" && /url\s*\(|expression\s*\(|@import|javascript\s*:/i.test(value)) {
          el.removeAttribute(attr.name);
          continue;
        }
      }
      walk(el);
    }
  };
  walk(template.content);
  return template.innerHTML;
}

function resolveAll(selector: string): Element[] {
  let nodes: Element[] = [];
  try {
    nodes = Array.from(document.querySelectorAll(selector));
  } catch {
    throw new Error("انتخابگر CSS نامعتبر است.");
  }
  return nodes.filter((el) => isElementVisible(el));
}

function resolveOne(selector: string, text?: string): Element {
  if (!isSelectorValid(selector)) throw new Error("انتخابگر CSS نامعتبر است.");
  const all = resolveAll(selector);
  if (text) {
    const needle = normalize(text).toLowerCase();
    const hit = all.find((el) => {
      const hay = [
        readElementText(el),
        el.getAttribute("aria-label") ?? "",
        el.getAttribute("title") ?? "",
        el.getAttribute("placeholder") ?? "",
        el.getAttribute("name") ?? "",
      ];
      return hay.some((h) => normalize(h).toLowerCase().includes(needle));
    });
    if (!hit) throw new Error(`المانی با متن «${text}» پیدا نشد.`);
    return hit;
  }
  if (!all.length) throw new Error(`المانی برای انتخابگر «${selector}» پیدا نشد.`);
  return all[0];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, Math.max(0, Math.min(3000, ms))));
}

async function waitForSelector(selector: string, timeoutMs: number): Promise<Element> {
  const started = Date.now();
  const timeout = Math.max(100, Math.min(8000, timeoutMs || 3000));
  while (true) {
    const hit = resolveAll(selector)[0];
    if (hit) return hit;
    if (Date.now() - started >= timeout) throw new Error(`مهلت انتظار برای «${selector}» تمام شد.`);
    await new Promise((resolve) => window.setTimeout(resolve, 80));
  }
}

export interface ExecutedActionOutcome {
  ok: boolean;
  summary: string;
  error?: string;
  output?: string;
  undo?: () => Promise<void>;
}

export async function executeDomActionPlan(
  plan: AssistantActionPlan,
  opts: { allowHtmlEdits: boolean; timeoutMs: number },
): Promise<ExecutedActionOutcome> {
  const before = captureBeforeState();
  const undoOps: Array<() => void> = [];
  const outputs: string[] = [];
  let timer: number | undefined;
  let timedOut = false;
  const settle = async () => {
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      } else {
        window.setTimeout(resolve, 50);
      }
    });
  };
  const run = async () => {
    for (let i = 0; i < plan.steps.length; i++) {
      if (timedOut) throw new Error("مهلت اجرای اقدام تمام شد.");
      const step: AssistantActionStep = plan.steps[i];
      try {
        await applyStep(step, opts, undoOps, outputs);
      } catch (e: any) {
        const msg = e instanceof Error ? e.message : "خطای نامشخص";
        throw new Error(`گام ${i + 1} (${step.op}): ${msg}`);
      }
      await settle();
    }
  };
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        timedOut = true;
        reject(new Error("مهلت اجرای اقدام تمام شد."));
      }, Math.max(1000, Math.min(30000, opts.timeoutMs || 6000)));
    });
    await Promise.race([run(), timeout]);
    if (timer !== undefined) window.clearTimeout(timer);
    const undo = async () => {
      for (const undoStep of plan.undoSteps || []) {
        try {
          await applyStep(undoStep, opts, [], []);
        } catch {
          /* best effort */
        }
      }
      for (const op of [...undoOps].reverse()) {
        try {
          op();
        } catch {
          /* best effort */
        }
      }
      restoreBeforeState(before);
      await settle();
    };
    return {
      ok: true,
      summary: plan.summary,
      ...(outputs.length ? { output: outputs.join(" | ").slice(0, 500) } : {}),
      undo,
    };
  } catch (e: any) {
    if (timer !== undefined) window.clearTimeout(timer);
    for (const op of [...undoOps].reverse()) {
      try {
        op();
      } catch {
        /* best effort */
      }
    }
    restoreBeforeState(before);
    return {
      ok: false,
      summary: plan.summary,
      error: e instanceof Error ? e.message : "اقدام ناموفق بود.",
    };
  }
}

async function applyStep(
  step: AssistantActionStep,
  opts: { allowHtmlEdits: boolean },
  undoOps: Array<() => void>,
  outputs: string[],
): Promise<void> {
  switch (step.op) {
    case "scroll": {
      const target = step.selector ? resolveOne(step.selector) : null;
      const behavior: ScrollBehavior = "auto";
      if (target) {
        if (!(target instanceof HTMLElement)) throw new Error("المان قابل اسکرول نیست.");
        if (step.to === "top") target.scrollTo({ top: 0, behavior });
        else if (step.to === "bottom") target.scrollTo({ top: target.scrollHeight, behavior });
        else target.scrollBy({ left: step.dx || 0, top: step.dy || 0, behavior });
      } else if (step.to === "top") {
        window.scrollTo({ top: 0, left: window.scrollX, behavior });
      } else if (step.to === "bottom") {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
      } else {
        window.scrollBy({ left: step.dx || 0, top: step.dy || 0, behavior });
      }
      return;
    }
    case "click": {
      const el = resolveOne(step.selector, step.text);
      if (!isElementVisible(el)) throw new Error("المان قابل مشاهده نیست.");
      if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") throw new Error("المان غیرفعال است.");
      if (el instanceof HTMLElement) el.focus({ preventScroll: true });
      (el as HTMLElement).click();
      return;
    }
    case "fill": {
      const el = resolveOne(step.selector);
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        if (el.disabled || el.readOnly) throw new Error("فیلد غیرفعال یا فقط‌خواندنی است.");
        const type = el instanceof HTMLInputElement ? el.type.toLowerCase() : "text";
        if (["checkbox", "radio", "file", "password", "hidden", "submit", "button"].includes(type)) throw new Error("این نوع فیلد قابل پر کردن نیست.");
        const prev = el.value;
        const next = step.append ? `${prev}${step.value}` : step.value;
        nativeSetValue(el, next);
        undoOps.push(() => {
          if (el.isConnected) nativeSetValue(el, prev);
        });
      } else if (el instanceof HTMLElement && el.isContentEditable) {
        const prev = el.textContent ?? "";
        const next = step.append ? `${prev}${step.value}` : step.value;
        el.focus({ preventScroll: true });
        el.textContent = next;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        undoOps.push(() => {
          el.textContent = prev;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        });
      } else {
        throw new Error("فیلد قابل پر کردن پیدا نشد.");
      }
      return;
    }
    case "select": {
      const el = resolveOne(step.selector);
      if (!(el instanceof HTMLSelectElement)) throw new Error("المان select نیست.");
      if (el.disabled) throw new Error("لیست انتخاب غیرفعال است.");
      const needle = normalize(step.value).toLowerCase();
      const opt = Array.from(el.options).find((o) => o.value === step.value)
        || Array.from(el.options).find((o) => normalize(o.textContent ?? "").toLowerCase() === needle)
        || Array.from(el.options).find((o) => normalize(o.textContent ?? "").toLowerCase().includes(needle))
        || Array.from(el.options).find((o) => normalize(o.value).toLowerCase() === needle);
      if (!opt) throw new Error(`گزینه «${step.value}» پیدا نشد.`);
      const prevValue = el.value;
      const prevIndex = el.selectedIndex;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      if (setter) setter.call(el, opt.value);
      else el.value = opt.value;
      opt.selected = true;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      undoOps.push(() => {
        if (!el.isConnected) return;
        const s = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
        if (s) s.call(el, prevValue);
        else el.value = prevValue;
        el.selectedIndex = prevIndex;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      return;
    }
    case "check": {
      const el = resolveOne(step.selector);
      if (!(el instanceof HTMLInputElement) || (el.type !== "checkbox" && el.type !== "radio")) throw new Error("چک‌باکس یا رادیو پیدا نشد.");
      if (el.disabled) throw new Error("ورودی غیرفعال است.");
      const prev = el.checked;
      if (el.checked !== step.checked) {
        if (el.type === "radio" && !step.checked) throw new Error("رادیو را نمی‌توان مستقیماً غیرفعال کرد.");
        el.click();
        if (el.checked !== step.checked) {
          el.checked = step.checked;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      undoOps.push(() => {
        if (!el.isConnected || el.checked === prev) return;
        if (el.disabled) return;
        el.checked = prev;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      return;
    }
    case "focus": {
      const el = resolveOne(step.selector);
      if (!(el instanceof HTMLElement)) throw new Error("المان قابل فوکوس نیست.");
      el.focus({ preventScroll: true });
      return;
    }
    case "waitFor": {
      await waitForSelector(step.selector, step.timeoutMs ?? 3000);
      return;
    }
    case "sleep": {
      await sleep(step.ms);
      return;
    }
    case "read": {
      const el = resolveOne(step.selector);
      const text = truncate(readElementText(el), 400);
      outputs.push(`${step.label ? `${step.label}: ` : ""}${text}`.slice(0, 500));
      return;
    }
    default: {
      if (!opts.allowHtmlEdits) throw new Error("ویرایش HTML/CSS/DOM غیرفعال است.");
      await applyHtmlStep(step, undoOps);
    }
  }
}

async function applyHtmlStep(step: AssistantActionStep, undoOps: Array<() => void>): Promise<void> {
  switch (step.op) {
    case "htmlSet": {
      const el = resolveOne(step.selector);
      const prev = el.innerHTML;
      el.innerHTML = sanitizeHtmlFragment(step.html);
      undoOps.push(() => {
        if (el.isConnected) el.innerHTML = prev;
      });
      return;
    }
    case "htmlAppend": {
      const el = resolveOne(step.selector);
      const template = document.createElement("template");
      template.innerHTML = sanitizeHtmlFragment(step.html);
      const nodes = Array.from(template.content.childNodes);
      el.appendChild(template.content);
      undoOps.push(() => nodes.forEach((n) => (n.parentNode as Node | null)?.removeChild?.(n)));
      return;
    }
    case "create": {
      const el = resolveOne(step.selector);
      const template = document.createElement("template");
      template.innerHTML = sanitizeHtmlFragment(step.html);
      const nodes = Array.from(template.content.childNodes);
      const parent = step.position === "before" || step.position === "after" ? el.parentNode : el;
      if (!parent) throw new Error("المان والد پیدا نشد.");
      if (step.position === "prepend") el.insertBefore(template.content, el.firstChild);
      else if (step.position === "before") parent.insertBefore(template.content, el);
      else if (step.position === "after") parent.insertBefore(template.content, el.nextSibling);
      else el.appendChild(template.content);
      undoOps.push(() => nodes.forEach((n) => (n.parentNode as Node | null)?.removeChild?.(n)));
      return;
    }
    case "textSet": {
      const el = resolveOne(step.selector);
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        const prev = el.value;
        nativeSetValue(el, step.text);
        undoOps.push(() => {
          if (el.isConnected) nativeSetValue(el, prev);
        });
      } else {
        const prev = el.innerHTML;
        el.textContent = step.text;
        undoOps.push(() => {
          if (el.isConnected) el.innerHTML = prev;
        });
      }
      return;
    }
    case "styleSet": {
      const el = resolveOne(step.selector);
      if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) throw new Error("المان استایل‌پذیر نیست.");
      const style = (el as HTMLElement).style;
      const prevValue = style.getPropertyValue(step.property);
      const prevPriority = style.getPropertyPriority(step.property);
      style.setProperty(step.property, step.value);
      undoOps.push(() => {
        if (prevValue) style.setProperty(step.property, prevValue, prevPriority);
        else style.removeProperty(step.property);
      });
      return;
    }
    case "attrSet": {
      const el = resolveOne(step.selector);
      const had = el.hasAttribute(step.name);
      const prev = had ? el.getAttribute(step.name) ?? "" : "";
      el.setAttribute(step.name, step.value);
      undoOps.push(() => {
        if (had) el.setAttribute(step.name, prev);
        else el.removeAttribute(step.name);
      });
      return;
    }
    case "classAdd": {
      const el = resolveOne(step.selector);
      const classes = step.value.split(/\s+/).filter(Boolean);
      const added = classes.filter((c) => !el.classList.contains(c));
      el.classList.add(...classes);
      undoOps.push(() => {
        for (const c of added) el.classList.remove(c);
      });
      return;
    }
    case "classRemove": {
      const el = resolveOne(step.selector);
      const classes = step.value.split(/\s+/).filter(Boolean);
      const removed = classes.filter((c) => el.classList.contains(c));
      el.classList.remove(...classes);
      undoOps.push(() => {
        for (const c of removed) el.classList.add(c);
      });
      return;
    }
    case "remove": {
      const el = resolveOne(step.selector);
      const parent = el.parentNode;
      if (!parent) throw new Error("المان والد پیدا نشد.");
      const next = el.nextSibling;
      parent.removeChild(el);
      undoOps.push(() => {
        if (!el.isConnected && parent.isConnected) parent.insertBefore(el, next);
      });
      return;
    }
    default:
      throw new Error("عملیات HTML مجاز نیست.");
  }
}

export type { AssistantStepResult };
