/*! Botler Widget Loader v2.2.0 — tiny launcher, lazy iframe, Shadow DOM isolation */
(function (w, d) {
  "use strict";
  var VERSION = "2.2.0";
  var existing = w.AIReceptionist;
  if (existing && existing.__loaded && existing.__version === VERSION) return;
  var preQueue = (existing && (existing._q || existing.q)) || [];
  var state = { tenantId: null, accentColor: "#10b981", position: "left", bubbleText: "", logoUrl: "", loaded: false, open: false, host: null, shadow: null, panel: null, iframe: null, launcher: null, base: "", waitingForBody: false, pendingOpen: false, pageContext: false };

  function detectBase() {
    var scripts = d.getElementsByTagName("script");
    for (var i = scripts.length - 1; i >= 0; i--) {
      var s = scripts[i];
      if (s.src && /widget(?:-[a-z0-9]+)?\.js(\?|$)/.test(s.src)) {
        var u = s.src.replace(/\/widget(?:-[a-z0-9]+)?\.js(\?.*)?$/, "");
        if (u) return u;
      }
    }
    return w.location.origin;
  }

  function safeColor(c) { return /^#[0-9a-fA-F]{3,8}$/.test(c || "") ? c : "#10b981"; }

  function elStyle(node, styles) { for (var k in styles) node.style[k] = styles[k]; }

  function build() {
    if (!state.tenantId || state.loaded) return;
    // Snippets placed in <head> can run before <body> exists (async/defer, GTM,
    // WPCode header mode). Defer building until the DOM is ready.
    if (!d.body) {
      if (!state.waitingForBody) {
        state.waitingForBody = true;
        var retry = function () { state.waitingForBody = false; build(); };
        if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", retry, { once: true });
        else setTimeout(retry, 0);
      }
      return;
    }
    state.loaded = true;
    state.base = detectBase();
    var host = d.createElement("div");
    host.id = "ai-receptionist-host";
    // Inline !important properties protect the host container from hostile global CSS.
    host.style.setProperty("position", "fixed", "important");
    host.style.setProperty("top", "0", "important");
    host.style.setProperty("left", "0", "important");
    host.style.setProperty("width", "0", "important");
    host.style.setProperty("height", "0", "important");
    host.style.setProperty("display", "block", "important");
    host.style.setProperty("visibility", "visible", "important");
    host.style.setProperty("opacity", "1", "important");
    host.style.setProperty("z-index", "2147483000", "important");
    host.style.setProperty("pointer-events", "none", "important");
    var shadow = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    state.host = host;
    state.shadow = shadow;

    var style = d.createElement("style");
    style.textContent =
      ":host{all:initial}*{box-sizing:border-box;font-family:Vazirmatn,system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif}" +
      ".launcher{position:fixed;bottom:calc(18px + env(safe-area-inset-bottom,0px));left:calc(18px + env(safe-area-inset-left,0px));z-index:2147483000;display:flex;align-items:center;gap:8px;border:0;cursor:pointer;border-radius:9999px;padding:10px 16px 10px 12px;min-height:48px;color:#fff;font-weight:600;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.25);pointer-events:auto;transition:transform .18s ease;background:var(--b-accent)}" +
      ".launcher.right{left:auto;right:calc(18px + env(safe-area-inset-right,0px))}" +
      ".launcher .icon{display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:rgba(255,255,255,.18)}" +
      ".launcher .logo{width:26px;height:26px;border-radius:9999px;object-fit:cover}" +
      ".launcher:hover{transform:scale(1.04)}" +
      ".launcher .txt{max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".panel{position:fixed;bottom:calc(78px + env(safe-area-inset-bottom,0px));left:calc(18px + env(safe-area-inset-left,0px));width:min(390px,calc(100vw - 24px));height:min(620px,calc(100dvh - 104px));max-height:calc(100vh - 104px);z-index:2147483000;border-radius:18px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.28);border:1px solid rgba(0,0,0,.08);background:#fff;display:none;pointer-events:auto}" +
      ".panel.right{left:auto;right:calc(18px + env(safe-area-inset-right,0px))}" +
      ".panel.open{display:flex;flex-direction:column}" +
      ".panel iframe{width:100%;height:100%;border:0;display:block;background:#fff}" +
      "@media (max-width:480px){.panel{left:8px;right:8px;width:auto;bottom:calc(74px + env(safe-area-inset-bottom,0px));height:calc(100dvh - 92px);max-height:none}.panel.right{left:8px;right:8px}.launcher.left{left:calc(12px + env(safe-area-inset-left,0px))}.launcher.right{right:calc(12px + env(safe-area-inset-right,0px))}}" +
      "@supports not (height:100dvh){.panel{max-height:calc(100vh - 104px)}}";
    shadow.appendChild(style);

    var launcher = d.createElement("button");
    launcher.type = "button";
    launcher.setAttribute("aria-label", "گفتگو با منشی");
    launcher.className = "launcher" + (state.position === "right" ? " right" : "");
    launcher.style.setProperty("--b-accent", state.accentColor);
    var logoSrc = state.logoUrl && /^(https:\/\/|data:image\/)/.test(state.logoUrl) ? state.logoUrl : "";
    launcher.innerHTML =
      (logoSrc ? '<img class="logo" alt="" src="' + logoSrc.replace(/"/g, "&quot;") + '">' : '<span class="icon"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 4v16" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M7 4.5h4.5a3.25 3.25 0 0 1 0 6.5H7" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 11h5a3.25 3.25 0 0 1 0 6.5H7" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19.3" cy="4.5" r="1.9" fill="#fbbf24"/></svg></span>') +
      '<span class="txt"></span>';
    launcher.querySelector(".txt").textContent = state.bubbleText || "گفتگو با منشی";
    launcher.addEventListener("click", function () { toggle(); });
    shadow.appendChild(launcher);
    state.launcher = launcher;
    d.body.appendChild(host);
    if (state.pendingOpen) { state.pendingOpen = false; setOpen(true); }

    // Record install health (best effort, non-blocking).
    try {
      fetch(state.base + "/api/widget/ping", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
        body: JSON.stringify({ tenantId: state.tenantId })
      }).catch(function () {});
    } catch (e) {}
  }

  function ensurePanel() {
    if (state.panel) return;
    var panel = d.createElement("div");
    panel.className = "panel" + (state.position === "right" ? " right" : "");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "گفتگوی منشی هوشمند");
    var iframe = d.createElement("iframe");
    iframe.title = "منشی هوشمند";
    iframe.setAttribute("allow", "microphone; clipboard-write");
    iframe.src = state.base + "/?embed=1&tenantId=" + encodeURIComponent(state.tenantId) + "&accent=" + encodeURIComponent(state.accentColor);
    panel.appendChild(iframe);
    state.shadow.appendChild(panel);
    state.panel = panel;
    state.iframe = iframe;
  }

  function setOpen(open) {
    if (!state.host) { state.pendingOpen = open; return; }
    if (open) ensurePanel();
    state.open = open;
    if (state.panel) state.panel.classList.toggle("open", open);
    if (state.launcher) state.launcher.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function toggle() { setOpen(!state.open); }

  w.addEventListener("message", function (ev) {
    if (!ev || !ev.data || ev.data.type !== "ai-receptionist:close") return;
    if (ev.origin && state.base && ev.origin !== state.base) return;
    setOpen(false);
  });

  function baseOrigin() {
    try {
      var a = d.createElement("a");
      a.href = state.base;
      return a.origin || (a.protocol + "//" + a.host);
    } catch (e) { return state.base; }
  }

  // Capture only the text actually visible in the current viewport. Runs only
  // after the widget iframe tells us the tenant owner enabled page context.
  function captureVisibleContext() {
    if (!d.body) return null;
    var vw = w.innerWidth || d.documentElement.clientWidth || 0;
    var vh = w.innerHeight || d.documentElement.clientHeight || 0;
    if (vw < 10 || vh < 10) return null;
    var MAX_TEXT = 6000;
    var parts = [];
    var total = 0;
    var visited = 0;
    var walker = d.createTreeWalker(d.body, 4, null, false);
    var node = null;
    var styleCache = typeof WeakMap !== "undefined" ? new WeakMap() : null;
    function intersects(r) {
      return !!r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    }
    function hiddenStyle(el) {
      if (!w.getComputedStyle) return false;
      var cs = styleCache ? styleCache.get(el) : null;
      if (!cs) {
        try { cs = w.getComputedStyle(el); } catch (e) { cs = null; }
        if (styleCache && cs) styleCache.set(el, cs);
      }
      return !!(cs && (cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse" || cs.opacity === "0"));
    }
    while ((node = walker.nextNode()) && visited < 4000 && total < MAX_TEXT) {
      visited++;
      var raw = node.nodeValue || "";
      if (!raw || !/\S/.test(raw)) continue;
      var el = node.parentElement;
      if (!el) continue;
      var tag = el.tagName ? el.tagName.toUpperCase() : "";
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEMPLATE" || tag === "SVG" || tag === "CANVAS" || tag === "IFRAME" || tag === "OBJECT") continue;
      var elem = el;
      var skip = false;
      while (elem && elem !== d.body) {
        var etag = elem.tagName ? elem.tagName.toUpperCase() : "";
        if (etag === "SCRIPT" || etag === "STYLE" || etag === "NOSCRIPT" || etag === "TEMPLATE" || etag === "SVG") { skip = true; break; }
        if (elem.id === "ai-receptionist-host" || elem.hidden || elem.getAttribute("aria-hidden") === "true" || elem.getAttribute("contenteditable") === "true") { skip = true; break; }
        elem = elem.parentElement;
      }
      if (skip) continue;
      var rect = el.getBoundingClientRect();
      if (!intersects(rect)) continue;
      if (hiddenStyle(el)) continue;
      if (rect.top < 0 || rect.bottom > vh) {
        try {
          var range = d.createRange();
          range.selectNodeContents(node);
          var rr = range.getBoundingClientRect();
          if (!intersects(rr)) continue;
        } catch (e) {}
      }
      var txt = raw.replace(/\s+/g, " ").trim();
      if (!txt) continue;
      if (total + txt.length + 1 > MAX_TEXT) txt = txt.slice(0, Math.max(0, MAX_TEXT - total - 1));
      if (txt) { parts.push(txt); total += txt.length + 1; }
    }
    var text = parts.join(" ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
    if (text.length < 20) return null;
    var title = (d.title || "").replace(/\s+/g, " ").trim().slice(0, 200);
    var href = "";
    try { href = w.location.href; } catch (e) {}
    if (!href) return null;
    return { url: href, title: title, text: text };
  }

  function sendToIframe(payload) {
    try {
      if (state.iframe && state.iframe.contentWindow) state.iframe.contentWindow.postMessage(payload, baseOrigin());
    } catch (e) {}
  }

  // Bridge page-context requests from the widget iframe. None of this runs
  // unless the owner-enabled session told the iframe to opt in.
  w.addEventListener("message", function (ev) {
    if (!ev || !ev.data || !state.iframe || ev.source !== state.iframe.contentWindow) return;
    var origin = baseOrigin();
    if (ev.origin && ev.origin !== origin) return;
    var type = ev.data.type;
    if (type === "ai-receptionist:page-context-config") {
      state.pageContext = ev.data.enabled === true;
      return;
    }
    if (type === "ai-receptionist:page-context-request") {
      var requestId = typeof ev.data.requestId === "string" ? ev.data.requestId : "";
      var context = null;
      if (state.pageContext) {
        try { context = captureVisibleContext(); } catch (e) { context = null; }
      }
      sendToIframe({ type: "ai-receptionist:page-context", requestId: requestId, context: context });
    }
  });

  function applyConfig(opts) {
    if (!opts || typeof opts !== "object") return;
    if (opts.__open) { if (state.loaded) setOpen(true); else state.pendingOpen = true; return; }
    if (opts.__close) { state.pendingOpen = false; if (state.loaded) setOpen(false); return; }
    if (opts.tenantId) state.tenantId = String(opts.tenantId);
    if (opts.accentColor) state.accentColor = safeColor(opts.accentColor);
    if (opts.position === "left" || opts.position === "right") state.position = opts.position;
    if (typeof opts.bubbleText === "string") state.bubbleText = opts.bubbleText.slice(0, 80);
    if (typeof opts.logoUrl === "string") state.logoUrl = opts.logoUrl;
    if (typeof opts.autoOpen === "boolean" && opts.autoOpen) setTimeout(function () { setOpen(true); }, 300);
    build();
  }

  function init(opts) {
    if (state.loaded) {
      if (opts && opts.tenantId && opts.tenantId !== state.tenantId) return; // idempotent single instance
      if (opts && opts.bubbleText && state.launcher) state.launcher.querySelector(".txt").textContent = String(opts.bubbleText).slice(0, 80);
      if (opts && opts.autoOpen) setOpen(true);
      return;
    }
    applyConfig(opts);
  }

  var api = {
    __loaded: true,
    __version: VERSION,
    __ready: true,
    _q: [],
    _init: applyConfig,
    _open: function () { setOpen(true); },
    _close: function () { setOpen(false); },
    init: init,
    open: function () { setOpen(true); },
    close: function () { setOpen(false); },
    version: VERSION,
  };
  w.AIReceptionist = api;
  // Backward-compatible legacy global stays AIReceptionist; BotlerWidget is the new alias.
  if (!w.BotlerWidget) w.BotlerWidget = api;
  // Drain calls queued before the loader executed (async/defer hosts).
  try {
    (preQueue || []).forEach(function (item) { applyConfig(item); });
  } catch (e) {}
})(window, document);
