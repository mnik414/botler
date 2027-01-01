/*! Botler Widget Loader v3.4.2 — strict no-default config gate + retrying config sync + no-placeholder mascot gate + mid-stare blink + chat skeleton + styles + 100 job-mascot launcher + AI site-aware chatter + dismissible/timed bubbles + perch + four-corner smart placement + query/media route rules + adjustable FAB size, lazy iframe, Shadow DOM isolation, page-assistant bridge */
(function (w, d) {
  "use strict";
  var VERSION = "3.4.2";
  var existing = w.AIReceptionist;
  if (existing && existing.__loaded && existing.__version === VERSION) return;
  var preQueue = (existing && (existing._q || existing.q)) || [];
  var teardownFns = [];
  var placementHistoryCleanup = null;
  var pageScrollLock = null;
  var state = {
    tenantId: null, accentColor: "#10b981", position: "left", positionExplicit: false, positionFromInit: false, launcherStyle: "classic", launcherSize: 100, bubbleText: "", bubbleBaseTimeoutMs: 3000, bubbleSmartTimeout: true, logoUrl: "",
    fontFamily: "", fontUrl: "", sessionId: "", eventQueue: [], eventTimer: null,
    identityEnabled: false, identityEndpoint: "", identityToken: "", identityChecked: false, identityFetchedAt: 0, identityPromise: null, identityTimer: null,
    loaded: false, destroyed: false, open: false, host: null, shadow: null, panel: null, iframe: null, launcher: null, scrim: null,
    base: "", waitingForBody: false, pendingOpen: false, pageContext: false,
    policy: null, widgetReady: false, pendingPtt: null, pendingPttTimer: null, pttPointer: null,
    holdTimer: null, holdStart: 0, suppressClick: false, assistantState: null, hud: null,
    undos: [], undoSeq: 0, activeAction: false, dragThreshold: 90, holdMs: 350,
    avatar: null, avatarConfig: null, avatarAsset: "", avatarLoading: false, avatarScriptEl: null, avatarSize: 0, mascotEntered: false, assistantName: "",
    language: "fa", configLoaded: false, configInflight: false, configAttempt: 0, configRetryTimer: null, configAbort: null, avatarRetryTimer: null, voiceAllowed: null,
    smartEnabled: false, smartMode: "smooth", placementToken: "", placement: "",
    routeRules: [], routeConfigLoaded: false, activeRouteRule: null, routeHidden: false,
    placementResolved: false, placementHiding: false, placementSeq: 0, placementAbort: null,
    placementTimer: null, placementLoadTimer: null, placementResizeTimer: null, placementLastPath: "", placementHistoryHooked: false,
    placementCacheMem: {}, greeted: false, helloPending: false, helloShown: false, stableViewportW: 0, stableViewportH: 0, routeResizeTimer: null,
    keyboardOpen: false, viewportSyncRaf: 0, viewportSettleTimer: 0,
    appearanceReady: false, panelReadyTimer: null, panelIframeSrc: "", panelIframeStarted: false, panelOpening: false, panelReadyPending: false, panelOpeningTimer: null, scrimMotionTimer: null,
    aiChatterEnabled: false, chatterLines: [], chatterCooldownMs: 90000, chatterLoading: false, chatterLoaded: false, chatterSeq: 0
  };
  function addWindowEventListener(type, fn, opts) {
    try { w.addEventListener(type, fn, opts); } catch (e) { return; }
    teardownFns.push(function () { try { w.removeEventListener(type, fn, opts); } catch (e) {} });
  }
  function addDocumentEventListener(type, fn, opts) {
    try { d.addEventListener(type, fn, opts); } catch (e) { return; }
    teardownFns.push(function () { try { d.removeEventListener(type, fn, opts); } catch (e) {} });
  }
  function addVisualViewportListener(type, fn) {
    var vv = w.visualViewport;
    if (!vv || typeof vv.addEventListener !== "function") return;
    try { vv.addEventListener(type, fn); } catch (e) { return; }
    teardownFns.push(function () { try { vv.removeEventListener(type, fn); } catch (e) {} });
  }
  function lockPageScroll() {
    if (pageScrollLock || !d.body) return;
    var b = d.body;
    var prevOverflow = b.style.getPropertyValue("overflow");
    var prevOverflowPrio = b.style.getPropertyPriority("overflow");
    var prevPaddingRight = b.style.getPropertyValue("padding-right");
    var prevPaddingRightPrio = b.style.getPropertyPriority("padding-right");
    var scrollbarWidth = (w.innerWidth || 0) - (d.documentElement ? d.documentElement.clientWidth : 0);
    b.style.setProperty("overflow", "hidden", "important");
    if (scrollbarWidth > 0) b.style.setProperty("padding-right", scrollbarWidth + "px", "important");
    pageScrollLock = {
      overflow: prevOverflow, overflowPrio: prevOverflowPrio,
      paddingRight: prevPaddingRight, paddingRightPrio: prevPaddingRightPrio
    };
  }
  function unlockPageScroll() {
    if (!pageScrollLock) return;
    var b = d.body;
    if (b) {
      if (pageScrollLock.overflow) b.style.setProperty("overflow", pageScrollLock.overflow, pageScrollLock.overflowPrio);
      else b.style.removeProperty("overflow");
      if (pageScrollLock.paddingRight) b.style.setProperty("padding-right", pageScrollLock.paddingRight, pageScrollLock.paddingRightPrio);
      else b.style.removeProperty("padding-right");
    }
    pageScrollLock = null;
  }
  var LAUNCHER_STYLES = { classic: 1, round: 1, logo: 1, mascot: 1 };
  var AVATAR_ACTIONS = { dance: 1, jump: 1, spin: 1, wave: 1, sing: 1, walk: 1, hide: 1, cookie: 1, nap: 1 };
  var AVATAR_MOODS = { happy: 1, love: 1, curious: 1, surprised: 1, sad: 1, grumpy: 1, sleepy: 1, dizzy: 1 };
  var AVATAR_SIZES = { sm: 92, md: 116, lg: 140 };
  var LAUNCHER_SIZE_MIN = 50, LAUNCHER_SIZE_MAX = 150;
  var FALLBACK_AVATAR_ASSET = "/widget-avatar-4b56556796.js";
  var CONFIG_REQUEST_TIMEOUT_MS = 8000;
  var CONFIG_RETRY_MAX_MS = 15000;
  function normalizeLauncherSize(v) {
    var n = typeof v === "number" ? v : Number(v);
    if (!isFinite(n)) return 100;
    return Math.max(LAUNCHER_SIZE_MIN, Math.min(LAUNCHER_SIZE_MAX, Math.round(n)));
  }
  function launcherScale() { return normalizeLauncherSize(state.launcherSize) / 100; }
  function retryDelayMs(attempt) {
    var n = Math.max(0, Math.min(4, Number(attempt) || 0));
    return Math.min(CONFIG_RETRY_MAX_MS, 1000 * Math.pow(2, n));
  }
  function isValidWidgetConfig(cfg) {
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return false;
    if (!LAUNCHER_STYLES[cfg.launcherStyle]) return false;
    if (cfg.launcherStyle === "mascot") {
      var av = cfg.avatar;
      if (!av || typeof av !== "object" || Array.isArray(av)) return false;
      if (typeof av.character !== "string" || !av.character.trim()) return false;
      if (typeof av.palette !== "string" || !av.palette.trim()) return false;
    }
    return true;
  }
  var BOTLER_MARK = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 4v16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M7 4.5h4.5a3.25 3.25 0 0 1 0 6.5H7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 11h5a3.25 3.25 0 0 1 0 6.5H7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19.3" cy="4.5" r="1.9" fill="#fbbf24"/></svg>';

  var SENSITIVE_TYPES = { password: 1, file: 1, hidden: 1 };
  var EXCLUDED_SELECTOR = "script,style,noscript,template,svg,canvas,img,video,audio,iframe,object,embed,map,area,[aria-hidden='true'],[data-assistant-ignore],[data-botler-widget],#ai-receptionist-host";
  var CONTROL_SELECTOR = "button, a[href], input, select, textarea, [role='button'], [role='tab'], [role='link'], [role='menuitem'], [role='switch'], [role='checkbox'], [role='radio'], [role='option'], [contenteditable='true'], [tabindex]:not([tabindex='-1'])";
  var ATTR_NAMES = ["id", "name", "type", "role", "placeholder", "title", "aria-label", "aria-selected", "aria-expanded", "aria-pressed", "aria-checked", "aria-current", "aria-controls", "aria-disabled", "disabled", "readonly", "required", "multiple", "open", "contenteditable"];
  var INTERACTIVE_TAGS = { A: 1, BUTTON: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, SUMMARY: 1 };
  var STRUCTURAL_TAGS = { MAIN: 1, SECTION: 1, ARTICLE: 1, HEADER: 1, FOOTER: 1, ASIDE: 1, NAV: 1, DIALOG: 1, FORM: 1, FIELDSET: 1, LEGEND: 1, LABEL: 1, UL: 1, OL: 1, LI: 1, DL: 1, DT: 1, DD: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1 };
  var ALLOWED_OPS = { scroll: 1, click: 1, fill: 1, select: 1, check: 1, focus: 1, waitFor: 1, sleep: 1, read: 1, htmlSet: 1, htmlAppend: 1, create: 1, textSet: 1, styleSet: 1, attrSet: 1, classAdd: 1, classRemove: 1, remove: 1 };
  var HTML_OPS = { htmlSet: 1, htmlAppend: 1, create: 1, textSet: 1, styleSet: 1, attrSet: 1, classAdd: 1, classRemove: 1, remove: 1 };
  var STYLE_PROPS = { color: 1, background: 1, "background-color": 1, border: 1, "border-color": 1, "border-width": 1, "border-style": 1, "border-radius": 1, padding: 1, "padding-top": 1, "padding-bottom": 1, "padding-left": 1, "padding-right": 1, margin: 1, "margin-top": 1, "margin-bottom": 1, "margin-left": 1, "margin-right": 1, "font-size": 1, "font-weight": 1, "font-style": 1, "text-align": 1, "text-decoration": 1, "line-height": 1, opacity: 1, display: 1, width: 1, height: 1 };
  var SAFE_ATTR_NAME = /^(?:class|id|title|role|tabindex|lang|dir|aria-[a-z0-9-]{1,40}|data-[a-z0-9-]{1,40})$/i;
  var SAFE_SELECTOR = /^[^<>]{1,300}$/;
  var UNSAFE_HTML = /<\s*\/?\s*(?:script|iframe|object|embed|link|meta|base|form|svg|math|style|template)\b|\son[a-z]+\s*=|(?:javascript|vbscript|data\s*:\s*text\/html)\s*:|style\s*=\s*[^>]*\burl\s*\(|expression\s*\(/i;
  var UNSAFE_CSS = /\burl\s*\(|expression\s*\(|javascript\s*:|@import/i;
  var DANGEROUS_TAGS = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1, BASE: 1, FORM: 1, SVG: 1, MATH: 1, TEMPLATE: 1 };
  var UNSAFE_URL = /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/i;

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
  var FONT_FAMILY_RE = /^[a-zA-Z0-9 _-]{1,80}$/;
  var FONT_URL_RE = /^https?:\/\/[^\s"'<>]{1,500}$/i;
  function safeFontFamily(v) { return typeof v === "string" && FONT_FAMILY_RE.test(v.trim()) ? v.trim() : ""; }
  function safeFontUrl(v) { return typeof v === "string" && FONT_URL_RE.test(v.trim()) ? v.trim() : ""; }
  function widgetFontStack() {
    return state.fontFamily
      ? '"' + state.fontFamily + '", Vazirmatn, system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif'
      : "Vazirmatn, system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif";
  }
  function applyWidgetFont() {
    if (state.host) {
      if (state.fontFamily) state.host.style.setProperty("--botler-font", widgetFontStack());
      else state.host.style.removeProperty("--botler-font");
    }
    if (!d.head) return;
    var st = d.getElementById("botler-widget-font-face");
    if (!state.fontFamily) {
      if (st && st.parentNode) st.parentNode.removeChild(st);
      return;
    }
    if (!st) {
      st = d.createElement("style");
      st.id = "botler-widget-font-face";
      d.head.appendChild(st);
    }
    st.textContent = state.fontUrl
      ? '@font-face{font-family:"' + state.fontFamily + '";src:url("' + state.fontUrl + '") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}'
      : "";
  }
  function ensureSessionId() {
    if (state.sessionId) return state.sessionId;
    var key = "botler:wsid:" + (state.tenantId || "");
    try {
      var existing = w.sessionStorage && w.sessionStorage.getItem(key);
      if (existing) { state.sessionId = existing; return existing; }
    } catch (e) {}
    var id = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    state.sessionId = id;
    try { w.sessionStorage && w.sessionStorage.setItem(key, id); } catch (e) {}
    return id;
  }
  function isIdentityFresh() {
    return state.identityChecked && Date.now() - state.identityFetchedAt < 75000;
  }
  function identityFingerprint(token) {
    if (!token) return "";
    try {
      var parts = String(token).split(".");
      if (parts.length !== 3) return String(token).slice(0, 60);
      var b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      var bin = w.atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var text = typeof w.TextDecoder === "function" ? new w.TextDecoder().decode(bytes) : bin;
      var obj = JSON.parse(text);
      return [obj.tenantId || "", obj.phone || "", obj.name || "", obj.customerId || "", obj.extra || ""].join("|");
    } catch (e) {
      return String(token).slice(0, 60);
    }
  }
  function refreshIdentityToken() {
    if (!state.identityEnabled || !state.identityEndpoint) {
      return Promise.resolve(state.identityToken);
    }
    if (state.identityPromise) return state.identityPromise;
    var ep = state.identityEndpoint;
    if (!/^\/api\/botler(?:\/[A-Za-z0-9_-]{1,80})+$/.test(ep)) return Promise.resolve("");
    var previousFingerprint = identityFingerprint(state.identityToken);
    var p = fetch(w.location.origin + ep, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    }).then(function (res) {
      return res && res.ok ? res.json().catch(function () { return null; }) : null;
    }).then(function (json) {
      var tok = json && typeof json.token === "string" ? json.token.trim().slice(0, 6000) : "";
      var nextFingerprint = identityFingerprint(tok);
      var changed = nextFingerprint !== previousFingerprint;
      state.identityToken = tok;
      state.identityChecked = true;
      state.identityFetchedAt = Date.now();
      if (changed && state.iframe && state.iframe.contentWindow) {
        try {
          state.iframe.contentWindow.postMessage({ type: "assistant:identity", identityToken: tok, identityChecked: true }, baseOrigin());
        } catch (e) {}
      }
      if (changed && state.aiChatterEnabled && state.chatterLoaded) requestChatterLines();
      return tok;
    }).catch(function () {
      state.identityChecked = false;
      state.identityFetchedAt = Date.now();
      return state.identityToken;
    });
    state.identityPromise = p;
    p.then(function () { state.identityPromise = null; }, function () { state.identityPromise = null; });
    return p;
  }
  function requestChatterLines() {
    if (state.destroyed || !state.aiChatterEnabled || !state.tenantId) return;
    var seq = ++state.chatterSeq;
    state.chatterLoading = true;
    var start = function (tok, checked) {
      if (state.destroyed || seq !== state.chatterSeq) { if (seq === state.chatterSeq) state.chatterLoading = false; return; }
      try {
        fetch(state.base + "/api/widget/chatter", {
          method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
          body: JSON.stringify({ tenantId: state.tenantId, identityToken: tok || "", identityChecked: checked === true })
        }).then(function (res) { return res && res.ok ? res.json() : null; }).then(function (data) {
          if (state.destroyed || seq !== state.chatterSeq) return;
          state.chatterLoading = false;
          state.chatterLoaded = true;
          if (!data || data.enabled !== true || !Array.isArray(data.lines)) {
            state.chatterLines = [];
            if (state.avatar && typeof state.avatar.setChatterLines === "function") state.avatar.setChatterLines([]);
            return;
          }
          var lines = [];
          for (var i = 0; i < data.lines.length && lines.length < 40; i++) {
            var item = data.lines[i];
            var text = item && typeof item === "object" && typeof item.text === "string" ? item.text : (typeof item === "string" ? item : "");
            text = text.replace(/\s+/g, " ").trim().slice(0, 160);
            if (text) lines.push(text);
          }
          state.chatterLines = lines;
          if (typeof data.cooldownSec === "number" && isFinite(data.cooldownSec)) {
            state.chatterCooldownMs = Math.max(15000, Math.min(600000, Math.round(data.cooldownSec * 1000)));
          }
          if (state.avatar && typeof state.avatar.setChatterLines === "function") state.avatar.setChatterLines(lines);
        }).catch(function () {
          if (seq === state.chatterSeq) { state.chatterLoading = false; state.chatterLoaded = true; }
        });
      } catch (e) {
        if (seq === state.chatterSeq) state.chatterLoading = false;
      }
    };
    if (state.identityEnabled && state.identityEndpoint) {
      refreshIdentityToken().then(function (tok) { start(tok, state.identityChecked); }).catch(function () { start("", false); });
    } else {
      start("", false);
    }
  }
  function flushWidgetEvents() {
    if (state.eventTimer) { clearTimeout(state.eventTimer); state.eventTimer = null; }
    if (!state.tenantId || !state.eventQueue.length) return;
    var batch = state.eventQueue.splice(0, 20);
    var base = state.base || detectBase();
    var payload = JSON.stringify({ tenantId: state.tenantId, sessionId: ensureSessionId(), events: batch });
    try {
      fetch(base + "/api/widget/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        keepalive: true,
        body: payload
      }).catch(function () {});
    } catch (e) {}
  }
  function trackWidgetEvent(name, meta) {
    if (!name) return;
    try {
      state.eventQueue.push({
        event: String(name).slice(0, 40),
        path: String((w.location && w.location.pathname) || "/").slice(0, 300),
        meta: meta && typeof meta === "object" && !Array.isArray(meta) ? meta : {}
      });
      if (state.eventQueue.length >= 15) { flushWidgetEvents(); return; }
      if (!state.eventTimer) state.eventTimer = setTimeout(flushWidgetEvents, 1500);
    } catch (e) {}
  }
  function elStyle(node, styles) { for (var k in styles) node.style[k] = styles[k]; }
  function el(tag, cls, text) {
    var n = d.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }


  function safeLogoSrc() { return state.logoUrl && /^(https:\/\/|data:image\/)/.test(state.logoUrl) ? state.logoUrl : ""; }
  function escAttr(v) { return String(v || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
  function mascotSize() {
    var av = state.avatarConfig && typeof state.avatarConfig === "object" ? state.avatarConfig : {};
    var base = AVATAR_SIZES[av.size] || AVATAR_SIZES.md;
    var vw = w.innerWidth || d.documentElement.clientWidth || 1024;
    var normalized = vw <= 600 ? Math.round(base * 0.82) : base;
    return Math.max(48, Math.round(normalized * launcherScale()));
  }
  function currentFabSize() {
    if (state.launcherStyle === "mascot") return mascotSize();
    return Math.max(24, Math.round(56 * launcherScale()));
  }
  function defaultBubbleText() { return state.bubbleText || "گفتگو با منشی"; }
  function launcherLabel() {
    var base = defaultBubbleText();
    if (state.launcherStyle !== "mascot") return base;
    return base + (state.voiceAllowed === false ? " — برای باز کردن بزنید" : " — برای باز کردن بزنید، برای صحبت نگه دارید");
  }
  var CORNERS = { "bottom-left": 1, "bottom-right": 1, "top-left": 1, "top-right": 1 };
  function isValidCorner(c) { return typeof c === "string" && CORNERS[c] === 1; }
  function baseCorner() { return state.position === "right" ? "bottom-right" : "bottom-left"; }
  function smartPreferredSide() {
    // Smart placement always prefers the right side for right-handed reach;
    // left corners are only used when the right side is blocked by fixed UI.
    return "right";
  }
  function detectStableViewport() {
    var vw = w.innerWidth || d.documentElement.clientWidth || 1024;
    var rawH = w.innerHeight || d.documentElement.clientHeight || 800;
    var mobileLike = /Android|iPhone|iPad|iPod|Mobile/i.test((typeof navigator !== "undefined" && navigator.userAgent) || "") || ((typeof navigator !== "undefined" && navigator.maxTouchPoints) || 0) > 0;
    if (!state.stableViewportW || !state.stableViewportH) { state.stableViewportW = vw; state.stableViewportH = rawH; }
    else {
      var widthChanged = vw !== state.stableViewportW;
      var deltaH = Math.abs(rawH - state.stableViewportH);
      var toolbarOnly = mobileLike && !widthChanged && deltaH > 0 && deltaH <= 180;
      if (!toolbarOnly) { state.stableViewportW = vw; state.stableViewportH = rawH; }
    }
    return { w: state.stableViewportW, h: state.stableViewportH };
  }
  // Geometry of the actually visible viewport (above the mobile keyboard).
  // Fixed panels are anchored to the layout viewport, so bottomGap translates
  // the visible bottom edge back into layout-viewport coordinates.
  function visualViewportState() {
    var layoutW = w.innerWidth || d.documentElement.clientWidth || 1024;
    var layoutH = w.innerHeight || d.documentElement.clientHeight || 800;
    var vv = w.visualViewport;
    if (!vv || typeof vv.height !== "number" || !Number.isFinite(vv.height) || vv.height <= 0) {
      return { w: layoutW, h: layoutH, bottomGap: 0, keyboard: false, available: false };
    }
    var offsetTop = typeof vv.offsetTop === "number" && Number.isFinite(vv.offsetTop) ? vv.offsetTop : 0;
    var bottomGap = Math.max(0, layoutH - (offsetTop + vv.height));
    var stableH = state.stableViewportH || layoutH;
    var shrunk = vv.height < stableH - 120;
    var focusedShrink = state.keyboardOpen && (vv.height < stableH - 100 || bottomGap > 100);
    return {
      w: layoutW,
      h: vv.height,
      bottomGap: bottomGap,
      keyboard: !!(shrunk || bottomGap > 120 || focusedShrink),
      available: true
    };
  }
  function refreshOpenPanelLayout() {
    if (state.destroyed) return;
    syncLauncherLayout();
    if (state.launcherStyle === "mascot" && state.avatar) {
      state.avatar.resize();
      if (state.open) {
        var perch = computePerch();
        if (perch) state.avatar.setPerch(perch);
      }
    }
  }
  function scheduleViewportRefresh(settle) {
    if (state.destroyed) return;
    if (!state.viewportSyncRaf) {
      state.viewportSyncRaf = w.requestAnimationFrame(function () {
        state.viewportSyncRaf = 0;
        refreshOpenPanelLayout();
      });
    }
    if (settle) {
      if (state.viewportSettleTimer) clearTimeout(state.viewportSettleTimer);
      state.viewportSettleTimer = setTimeout(function () {
        state.viewportSettleTimer = 0;
        if (!state.destroyed) refreshOpenPanelLayout();
      }, 220);
    }
  }
  function parsePlacement(v) {
    if (isValidCorner(v)) return { kind: "corner", placement: v, corner: v };
    return null;
  }
  function basePlacement() { return baseCorner(); }
  function clampRouteNumber(value, min, max, fallback) {
    var n = typeof value === "number" ? value : Number(value);
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }
  function normalizeRoutePathname(path) {
    var s = String(path || "/").split("?")[0].split("#")[0] || "/";
    s = s.replace(/\/{2,}/g, "/");
    if (s.length > 1 && s.charAt(s.length - 1) === "/") s = s.slice(0, -1);
    return s.charAt(0) === "/" ? s : "/" + s;
  }
  function normalizeRoutePattern(value) {
    var s = typeof value === "string" ? value.trim().split("?")[0].split("#")[0] : "";
    if (!s) return "";
    s = s.replace(/\/{2,}/g, "/").slice(0, 200);
    if (s.charAt(0) !== "/") return "";
    if (s.length > 1 && s.charAt(s.length - 1) === "/" && s.slice(-2) !== "/*") s = s.slice(0, -1);
    if (/[\s<>"'`\\]/.test(s)) return "";
    return s;
  }
  function normalizeRouteQuery(value) {
    var s = typeof value === "string" ? value.trim() : "";
    if (!s) return "";
    var hash = s.indexOf("#");
    if (hash >= 0) s = s.slice(0, hash);
    if (s.charAt(0) === "?") s = s.slice(1);
    s = s.trim().slice(0, 200);
    if (!s || /[\s<>"'`\\#]/.test(s)) return "";
    return s;
  }
  function cleanRouteWidth(value) {
    if (value === null || value === undefined || value === "") return null;
    var n = typeof value === "number" ? value : Number(value);
    if (!isFinite(n) || n <= 0) return null;
    return Math.max(1, Math.min(10000, Math.round(n)));
  }
  function sanitizeRouteRules(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [], seen = {};
    for (var i = 0; i < raw.length && out.length < 30; i++) {
      var r = raw[i];
      if (!r || typeof r !== "object" || Array.isArray(r)) continue;
      var rawPath = typeof r.path === "string" ? r.path.trim() : "";
      var inlineQuery = "";
      var hashIdx = rawPath.indexOf("#");
      if (hashIdx >= 0) rawPath = rawPath.slice(0, hashIdx);
      var qIdx = rawPath.indexOf("?");
      if (qIdx >= 0) { inlineQuery = rawPath.slice(qIdx + 1); rawPath = rawPath.slice(0, qIdx); }
      var path = normalizeRoutePattern(rawPath);
      if (!path) continue;
      var explicitQuery = r.query !== undefined && r.query !== null ? String(r.query).trim() : "";
      var query = normalizeRouteQuery(explicitQuery || inlineQuery);
      var minWidth = cleanRouteWidth(r.minWidth);
      var maxWidth = cleanRouteWidth(r.maxWidth);
      var key = path + "|" + query + "|" + (minWidth === null ? "" : minWidth) + "|" + (maxWidth === null ? "" : maxWidth);
      if (seen[key]) continue;
      seen[key] = 1;
      out.push({
        path: path,
        query: query,
        minWidth: minWidth,
        maxWidth: maxWidth,
        hidden: r.hidden === true,
        corner: r.corner === "bottom-left" ? "bottom-left" : "bottom-right",
        marginX: clampRouteNumber(r.marginX, 0, 600, 16),
        marginY: clampRouteNumber(r.marginY, 0, 800, 16)
      });
    }
    return out;
  }
  function routeWildcardMatch(pattern, value) {
    if (pattern === "*") return true;
    if (pattern.indexOf("*") < 0) return value === pattern;
    var parts = pattern.split("*");
    var rx = "^";
    for (var i = 0; i < parts.length; i++) {
      rx += parts[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (i < parts.length - 1) rx += ".*";
    }
    rx += "$";
    try { return new RegExp(rx).test(value); } catch (e) { return false; }
  }
  function routeRuleMatches(pattern, pathname) {
    if (!pattern) return false;
    if (pattern.indexOf("*") < 0) return pathname === pattern;
    return routeWildcardMatch(pattern, pathname);
  }
  function decodeRouteQueryPart(part) {
    try { return decodeURIComponent(String(part || "").replace(/\+/g, " ")); } catch (e) { return String(part || ""); }
  }
  function routeQueryMatches(pattern, search) {
    var raw = normalizeRouteQuery(pattern);
    if (!raw) return true;
    var actual = new URLSearchParams(search || "");
    if (raw === "*") return Array.from(actual.keys()).length > 0;
    var pairs = raw.split("&");
    for (var i = 0; i < pairs.length; i++) {
      var pair = pairs[i];
      if (!pair) continue;
      var eq = pair.indexOf("=");
      var keyRaw = eq >= 0 ? pair.slice(0, eq) : pair;
      var valRaw = eq >= 0 ? pair.slice(eq + 1) : "";
      var key = decodeRouteQueryPart(keyRaw);
      var val = decodeRouteQueryPart(valRaw);
      if (!key || !actual.has(key)) return false;
      if (val === "*" || val === "") continue;
      var values = actual.getAll(key);
      var matched = false;
      for (var j = 0; j < values.length; j++) {
        if (routeWildcardMatch(val, values[j])) { matched = true; break; }
      }
      if (!matched) return false;
    }
    return true;
  }
  function routeWidthMatches(rule, width) {
    if (rule.minWidth !== null && rule.minWidth !== undefined && width < rule.minWidth) return false;
    if (rule.maxWidth !== null && rule.maxWidth !== undefined && width > rule.maxWidth) return false;
    return true;
  }
  function routeRuleScore(rule, pathname, search, width) {
    if (!rule || !rule.path || !routeRuleMatches(rule.path, pathname)) return -1;
    if (!routeQueryMatches(rule.query, search)) return -1;
    if (!routeWidthMatches(rule, width)) return -1;
    var pathExact = rule.path.indexOf("*") < 0;
    var score = (pathExact ? 100000 : 10000) + rule.path.replace(/\*/g, "").length * 100 + rule.path.length;
    if (rule.query) {
      var pairs = rule.query.split("&").filter(function (x) { return !!x; }).length;
      score += 5000 + pairs * 100 + Math.min(rule.query.length, 200);
    }
    if (rule.minWidth !== null || rule.maxWidth !== null) {
      var maxW = rule.maxWidth !== null && rule.maxWidth !== undefined ? rule.maxWidth : 10000;
      var minW = rule.minWidth !== null && rule.minWidth !== undefined ? rule.minWidth : 1;
      var span = maxW - minW;
      score += 2000 + (rule.minWidth !== null ? 300 : 0) + (rule.maxWidth !== null ? 300 : 0) - Math.min(200, Math.max(0, Math.round(span / 50)));
    }
    return score;
  }
  function findActiveRouteRule() {
    var pathname = normalizeRoutePathname((w.location && w.location.pathname) || "/");
    var search = (w.location && w.location.search) || "";
    var width = w.innerWidth || (d.documentElement && d.documentElement.clientWidth) || 1024;
    var rules = state.routeRules || [];
    var best = null, bestScore = -1;
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      var score = routeRuleScore(rule, pathname, search, width);
      if (score > bestScore) { best = rule; bestScore = score; }
    }
    return best;
  }
  function applyRouteOffsetVars(rule) {
    if (!state.host) return;
    var s = state.host.style;
    if (rule && !rule.hidden) {
      var x = rule.marginX + "px";
      var y = rule.marginY + "px";
      s.setProperty("--b-fab-left", x);
      s.setProperty("--b-fab-right", x);
      s.setProperty("--b-fab-bottom", y);
      s.setProperty("--b-fab-top", y);
    } else {
      s.removeProperty("--b-fab-left");
      s.removeProperty("--b-fab-right");
      s.removeProperty("--b-fab-bottom");
      s.removeProperty("--b-fab-top");
    }
  }
  function cancelSmartPlacementRun() {
    if (state.placementAbort) { try { state.placementAbort.abort(); } catch (e) {} state.placementAbort = null; }
    if (state.placementTimer) { clearTimeout(state.placementTimer); state.placementTimer = null; }
    if (state.placementLoadTimer) { clearTimeout(state.placementLoadTimer); state.placementLoadTimer = null; }
    if (state.placementResizeTimer) { clearTimeout(state.placementResizeTimer); state.placementResizeTimer = null; }
    state.placementSeq++;
  }
  function activePlacement() {
    return parsePlacement(state.placement) || parsePlacement(basePlacement());
  }
  function activeCorner() { var p = activePlacement(); return p && p.corner ? p.corner : baseCorner(); }
  function placementIsRight(p) {
    p = p || activePlacement();
    if (p && p.kind === "corner") return cornerIsRight(p.corner);
    return state.position === "right";
  }
  function cornerIsTop(c) { return c.indexOf("top-") === 0; }
  function cornerIsRight(c) { return c.slice(-5) === "right"; }
  function applyCornerClasses(el, c) {
    if (!el) return;
    el.classList.toggle("right", cornerIsRight(c));
    el.classList.toggle("corner-top", cornerIsTop(c));
  }
  function applyPlacementVisibility() {
    if (!state.launcher) return;
    var hide = (state.smartEnabled && !state.placementResolved) || state.placementHiding;
    state.launcher.classList.toggle("b-place-wait", !!hide);
    var isMascot = state.launcherStyle === "mascot";
    state.launcher.classList.toggle("b-open-hidden", !!state.open && !isMascot && !hide);
  }
  function syncLauncherLayout() {
    var p = activePlacement();
    var stable = detectStableViewport();
    var vv = visualViewportState();
    var keyboard = vv.available && vv.keyboard;
    var vp = keyboard ? { w: vv.w, h: vv.h } : stable;
    var right = placementIsRight(p);
    var isMascot = state.launcherStyle === "mascot";
    var margin = vp.w <= 480 ? 8 : 16;
    var gap = isMascot ? mascotSize() + 26 : 78;
    if (state.panel) {
      state.panel.classList.toggle("right", right);
      state.panel.style.top = "auto";
      var bottomGap = keyboard ? Math.max(0, Math.round(vv.bottomGap)) : 0;
      state.panel.style.bottom = bottomGap > 0
        ? (margin + bottomGap) + "px"
        : "calc(" + margin + "px + env(safe-area-inset-bottom,0px))";
      if (vp.w <= 480) {
        state.panel.style.left = "8px"; state.panel.style.right = "8px"; state.panel.style.width = "auto";
      } else if (right) {
        state.panel.style.left = "auto"; state.panel.style.right = margin + "px";
      } else {
        state.panel.style.left = margin + "px"; state.panel.style.right = "auto";
      }
      var reserve = isMascot ? Math.ceil(mascotSize() * 0.89) + 12 : 0;
      var maxH = Math.max(220, Math.floor(vp.h - reserve - margin - 6));
      state.panel.style.height = "min(620px," + maxH + "px)";
      state.panel.style.maxHeight = maxH + "px";
    }
    applyPlacementVisibility();
    if (state.hud) {
      state.hud.classList.toggle("right", right);
      state.hud.style.top = "";
      var routeRule = state.activeRouteRule && !state.activeRouteRule.hidden ? state.activeRouteRule : null;
      if (routeRule) {
        var hudOffset = routeRule.marginY + (isMascot ? Math.ceil(mascotSize()) + 10 : 60);
        state.hud.style.bottom = "calc(" + hudOffset + "px + env(safe-area-inset-bottom,0px))";
      } else {
        state.hud.style.bottom = isMascot ? "calc(" + (gap + 2) + "px + env(safe-area-inset-bottom,0px))" : "";
      }
    }
  }
  function computePerch() {
    if (!state.panel || !state.open) return null;
    var pr = state.panel.getBoundingClientRect();
    if (!pr || pr.width < 10 || pr.height < 10) return null;
    var vw = w.innerWidth || d.documentElement.clientWidth || 1024;
    var ms = mascotSize();
    var x = Math.max(4, Math.min(pr.left + 20, vw - ms - 4));
    // Keep the mascot glued to the real panel top edge. If the panel top goes
    // above a very short visible viewport (landscape keyboard), y is negative
    // and the mascot leaves the screen with it instead of being clamped.
    var y = Math.round(pr.top - ms * 0.89);
    return { x: Math.round(x), y: y };
  }
  function greetOnce() {
    if (state.open || state.helloShown || !state.avatar || typeof state.avatar.hello !== "function") return;
    state.helloShown = true;
    state.avatar.hello();
  }
  function remountLauncher() {
    if (!state.shadow || state.destroyed) return;
    if (state.avatar) {
      try { state.avatar.destroy(); } catch (e) {}
      state.avatar = null;
    }
    if (state.launcher && state.launcher.parentNode) state.launcher.parentNode.removeChild(state.launcher);
    state.launcher = null;
    mountLauncher();
  }
  function mountLauncher() {
    if (!state.shadow || state.destroyed || !state.appearanceReady) return;
    var styleName = LAUNCHER_STYLES[state.launcherStyle] ? state.launcherStyle : "classic";
    // Mascot launchers need the avatar runtime before anything is shown. Never
    // paint the temporary icon-circle placeholder: the first visible state
    // must be the real mascot starting its entrance drop.
    if (styleName === "mascot") {
      var avCfg = state.avatarConfig;
      if (!avCfg || typeof avCfg !== "object" || typeof avCfg.character !== "string" || !avCfg.character.trim()) return;
      if (!state.avatarAsset) state.avatarAsset = FALLBACK_AVATAR_ASSET;
      if (!w.BotlerAvatar || !w.BotlerAvatar.mount) {
        loadAvatarRuntime();
        return;
      }
    }
    var launcher = d.createElement("button");
    launcher.type = "button";
    launcher.className = "launcher" + (styleName === "classic" ? "" : " style-" + styleName);
    applyCornerClasses(launcher, activeCorner());
    launcher.setAttribute("data-style", styleName);
    launcher.setAttribute("aria-label", launcherLabel());
    launcher.setAttribute("aria-expanded", state.open ? "true" : "false");
    launcher.style.setProperty("--b-accent", state.accentColor);
    launcher.style.setProperty("--b-scale", String(launcherScale()));
    var logoSrc = safeLogoSrc();
    var icon = '<span class="icon" aria-hidden="true">' + BOTLER_MARK + '</span>';
    if (styleName === "mascot") {
      launcher.className += " mascot";
      launcher.style.width = mascotSize() + "px";
      launcher.style.height = mascotSize() + "px";
      launcher.innerHTML = icon + '<span class="txt"></span>';
    } else if (styleName === "round") {
      launcher.innerHTML = logoSrc ? '<img class="logo" alt="" src="' + escAttr(logoSrc) + '">' : icon;
    } else if (styleName === "logo") {
      launcher.innerHTML = logoSrc ? '<img class="logo" alt="" src="' + escAttr(logoSrc) + '">' : icon + '<span class="txt"></span>';
    } else {
      launcher.innerHTML = (logoSrc ? '<img class="logo" alt="" src="' + escAttr(logoSrc) + '">' : icon) + '<span class="txt"></span>';
    }
    var txt = launcher.querySelector(".txt");
    if (txt) txt.textContent = defaultBubbleText();
    launcher.addEventListener("click", function (ev) {
      if (state.suppressClick) { state.suppressClick = false; try { ev.preventDefault(); } catch (e) {} return; }
      trackWidgetEvent("launcher_click", { style: styleName, action: styleName === "mascot" && state.open ? "poke" : state.open ? "close" : "open" });
      if (styleName === "mascot" && state.open) { if (state.avatar) state.avatar.poke(); return; }
      handleLauncherActivate();
    });
    launcher.addEventListener("pointerdown", onLauncherPointerDown);
    launcher.addEventListener("pointermove", onLauncherPointerMove);
    launcher.addEventListener("pointerup", onLauncherPointerUp);
    launcher.addEventListener("pointercancel", onLauncherPointerCancel);
    launcher.addEventListener("contextmenu", function (ev) { try { ev.preventDefault(); } catch (e) {} });
    state.launcher = launcher;
    state.avatarSize = styleName === "mascot" ? mascotSize() : 0;
    if (state.hud && state.hud.parentNode === state.shadow) state.shadow.insertBefore(launcher, state.hud);
    else state.shadow.appendChild(launcher);
    if (styleName !== "mascot") applyPlacementToLauncher(state.placement || baseCorner(), false);
    else { var ap = activePlacement(); applyCornerClasses(launcher, ap && ap.corner ? ap.corner : placementIsRight(ap) ? "bottom-right" : "bottom-left"); }
    applyPlacementVisibility();
    syncLauncherLayout();
    updateLauncherVisual();
    if (styleName === "mascot") mountMascot();
  }
  function scheduleAvatarRetry(fn) {
    if (state.destroyed) return;
    var delay = retryDelayMs(state.avatarLoadAttempt++);
    if (state.avatarRetryTimer) clearTimeout(state.avatarRetryTimer);
    state.avatarRetryTimer = setTimeout(function () {
      state.avatarRetryTimer = null;
      if (state.destroyed || !state.appearanceReady || state.launcherStyle !== "mascot") return;
      try { fn(); } catch (e) {}
    }, delay);
  }
  function removeLauncherForRetry() {
    if (state.avatar) {
      try { state.avatar.destroy(); } catch (e) {}
      state.avatar = null;
    }
    if (state.launcher && state.launcher.parentNode) {
      try { state.launcher.parentNode.removeChild(state.launcher); } catch (e) {}
    }
    state.launcher = null;
    state.avatarSize = 0;
  }
  function loadAvatarRuntime() {
    if (state.destroyed || !state.avatarAsset || state.avatarLoading || state.launcherStyle !== "mascot" || !state.appearanceReady) return;
    if (w.BotlerAvatar && w.BotlerAvatar.mount) {
      if (state.launcher) mountMascot();
      else mountLauncher();
      return;
    }
    state.avatarLoading = true;
    var s = d.createElement("script");
    s.src = state.base + state.avatarAsset;
    s.async = true;
    s.onload = function () {
      state.avatarLoading = false;
      state.avatarScriptEl = null;
      if (state.destroyed || !state.appearanceReady || state.launcherStyle !== "mascot") return;
      if (state.launcher) mountMascot();
      else mountLauncher();
    };
    s.onerror = function () {
      state.avatarLoading = false;
      state.avatarScriptEl = null;
      try { if (s.parentNode) s.parentNode.removeChild(s); } catch (e) {}
      if (state.destroyed || !state.appearanceReady || state.launcherStyle !== "mascot") return;
      // Never swap the mascot for a default/round launcher. Stay hidden and retry.
      scheduleAvatarRetry(function () { loadAvatarRuntime(); });
    };
    state.avatarScriptEl = s;
    (d.head || d.documentElement).appendChild(s);
  }
  function mountMascot() {
    if (state.destroyed) return;
    if (!state.launcher || state.launcherStyle !== "mascot" || !state.launcher.classList.contains("mascot")) return;
    if (state.avatar) return;
    if (!w.BotlerAvatar || !w.BotlerAvatar.mount) { loadAvatarRuntime(); return; }
    var av = state.avatarConfig;
    if (!av || typeof av !== "object" || typeof av.character !== "string" || !av.character.trim() || typeof av.palette !== "string" || !av.palette.trim()) {
      removeLauncherForRetry();
      return;
    }
    var inter = av.interactions && typeof av.interactions === "object" ? av.interactions : {};
    var size = mascotSize();
    state.launcher.innerHTML = "";
    try {
      state.avatar = w.BotlerAvatar.mount({
        mode: "fixed",
        host: state.shadow,
        anchorEl: state.launcher,
        character: av.character,
        palette: av.palette,
        customColor: typeof av.customColor === "string" ? av.customColor : "",
        name: state.assistantName || (typeof av.name === "string" ? av.name : ""),
        size: size,
        position: state.position === "right" ? "right" : "left",
        corner: activeCorner(),
        marginX: state.activeRouteRule && !state.activeRouteRule.hidden ? state.activeRouteRule.marginX : undefined,
        marginY: state.activeRouteRule && !state.activeRouteRule.hidden ? state.activeRouteRule.marginY : undefined,
        showShadow: av.shadow !== false,
        language: state.language || "fa",
        interactions: inter,
        actions: Array.isArray(inter.actions) ? inter.actions.slice(0, 12) : undefined,
        chatterLines: state.aiChatterEnabled && Array.isArray(state.chatterLines) ? state.chatterLines.slice(0, 40) : [],
        chatterCooldownMs: state.chatterCooldownMs || 90000,
        bubbleBaseTimeoutMs: state.bubbleBaseTimeoutMs || 3000,
        bubbleSmartTimeout: state.bubbleSmartTimeout !== false,
        entrance: !state.mascotEntered && !(state.smartEnabled && !state.placementResolved),
        onPoke: function (count) { trackWidgetEvent("mascot_poke", { count: count, style: state.launcherStyle }); },
        onAction: function (action) { trackWidgetEvent("mascot_action", { action: action, style: state.launcherStyle }); }
      });
      state.avatarSize = size;
      state.mascotEntered = true;
      state.avatarLoadAttempt = 0;
      var phase = state.assistantState ? state.assistantState.phase : "idle";
      if (phase && phase !== "idle") state.avatar.setPhase(phase);
      if (state.open) {
        syncLauncherLayout();
        var perch = computePerch();
        if (perch) state.avatar.setPerch(perch);
        state.avatar.setOpen(true);
      } else if (state.helloPending) {
        greetOnce();
      }
      applyPlacementVisibility();
    } catch (e) {
      state.avatar = null;
      removeLauncherForRetry();
      scheduleAvatarRetry(function () { mountLauncher(); });
    }
  }
  function applyAvatarCue(cue) {
    if (!cue || typeof cue !== "object" || !state.avatar) return;
    if (typeof cue.text === "string" && cue.text.trim()) state.avatar.speak(cue.text.slice(0, 600));
    if (typeof cue.mood === "string" && AVATAR_MOODS[cue.mood]) state.avatar.setMood(cue.mood, 6500);
    if (typeof cue.action === "string" && AVATAR_ACTIONS[cue.action]) state.avatar.playAction(cue.action);
  }
  // ── Smart FAB placement (only the four corners; fixed/sticky UI only)
  function placementLabel(el) {
    var l = el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("placeholder") || el.getAttribute("name") || "";
    var tag = el.tagName ? el.tagName.toUpperCase() : "";
    var role = (el.getAttribute("role") || "").toLowerCase();
    if (!l && (tag === "BUTTON" || tag === "A" || role === "button" || role === "link")) {
      l = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    }
    return String(l || "").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 48);
  }
  function placementRect(el) {
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }
  function capturePlacementLayout() {
    var vp = detectStableViewport();
    var vw = vp.w, vh = vp.h;
    var regions = [], controls = [], regSeen = {}, ctlSeen = {};
    var body = d.body;
    var all = body ? body.getElementsByTagName("*") : [];
    var total = all.length || 0;
    var limit = Math.min(total, 3200);
    var anchorMemo = typeof WeakMap === "function" ? new WeakMap() : null;
    function notFullViewport(node) {
      try {
        var nr = node.getBoundingClientRect();
        return nr.width < vw * 0.97 || nr.height < vh * 0.97;
      } catch (e) { return true; }
    }
    function anchoredPos(el, ownPos) {
      if ((ownPos === "fixed" || ownPos === "sticky") && notFullViewport(el)) return ownPos;
      if (anchorMemo && anchorMemo.has(el)) return anchorMemo.get(el);
      var path = [], cur = el, found = "static";
      while (cur && cur !== body && cur !== d.documentElement) {
        if (anchorMemo && anchorMemo.has(cur)) { found = anchorMemo.get(cur); break; }
        path.push(cur);
        var c;
        try { c = w.getComputedStyle(cur); } catch (e) { c = null; }
        var p = c && c.position ? c.position : "static";
        if ((p === "fixed" || p === "sticky") && notFullViewport(cur)) { found = p; break; }
        cur = cur.parentElement;
      }
      if (anchorMemo) {
        for (var m = 0; m < path.length; m++) { try { anchorMemo.set(path[m], found); } catch (e) {} }
      }
      return found;
    }
    function collect(el) {
      if (!el) return;
      if (el.id === "ai-receptionist-host" || el.hasAttribute("data-botler-widget") || el.hasAttribute("data-assistant-ignore") || el.getAttribute("aria-hidden") === "true") return;
      var tag = el.tagName ? el.tagName.toUpperCase() : "";
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEMPLATE" || tag === "SVG" || tag === "IFRAME" || tag === "CANVAS" || tag === "OBJECT") return;
      if (el.closest && el.closest("#ai-receptionist-host,[data-botler-widget],[aria-hidden='true']")) return;
      var r;
      try { r = el.getBoundingClientRect(); } catch (e) { return; }
      if (r.width < 8 || r.height < 8 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return;
      var cs;
      try { cs = w.getComputedStyle(el); } catch (e) { return; }
      if (!cs || cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse" || cs.opacity === "0") return;
      var pos = cs.position || "static";
      var role = (el.getAttribute("role") || "").toLowerCase();
      var rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      // Only non-moving UI matters: fixed/sticky bars, bottom sheets, floating
      // widgets and dialogs. Scrollable in-flow content is ignored.
      var isRegion = pos === "fixed" || pos === "sticky" || tag === "DIALOG" || role === "dialog" || role === "alertdialog";
      if (isRegion && regions.length < 28) {
        var full = rect.w >= vw * 0.97 && rect.h >= vh * 0.97;
        if (!full) {
          var key = tag + "|" + pos + "|" + role + "|" + rect.x + "|" + rect.y + "|" + rect.w + "|" + rect.h;
          if (!regSeen[key]) {
            regSeen[key] = 1;
            regions.push({ tag: tag.toLowerCase(), pos: pos, role: role, label: placementLabel(el), x: rect.x, y: rect.y, w: rect.w, h: rect.h });
          }
        }
      }
      var isControl = tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || role === "button" || role === "link";
      if (isControl && controls.length < 40) {
        if (tag === "INPUT") {
          var type = String(el.getAttribute("type") || "text").toLowerCase();
          if (type === "hidden" || type === "password" || type === "file" || SENSITIVE_TYPES[type] === 1) return;
        }
        var cpos = anchoredPos(el, pos);
        if (cpos !== "fixed" && cpos !== "sticky") return;
        var ckey = tag + "|" + rect.x + "|" + rect.y + "|" + rect.w + "|" + rect.h + "|" + (el.getAttribute("href") || "");
        if (!ctlSeen[ckey]) {
          ctlSeen[ckey] = 1;
          controls.push({ kind: tag === "A" ? "link" : tag.toLowerCase(), label: placementLabel(el), pos: cpos, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
        }
      }
    }
    if (total <= 3200) {
      for (var i = 0; i < limit; i++) collect(all[i]);
    } else {
      for (var j = 0; j < 2500; j++) collect(all[j]);
      for (var k = Math.max(2500, total - 700); k < total; k++) collect(all[k]);
    }
    return {
      path: String(w.location.pathname || "/").slice(0, 200),
      title: String(d.title || "").slice(0, 120),
      layout: { viewport: { w: vw, h: vh }, fabSize: currentFabSize(), regions: regions, controls: controls }
    };
  }
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16);
  }
  function placementSignature(captured) {
    var l = captured.layout;
    var json = JSON.stringify([2, l.viewport, l.fabSize, l.regions, l.controls, smartPreferredSide()]);
    return fnv1a(json) + "-" + json.length.toString(16);
  }
  function placementCacheKey(sig) { return "butler:place:" + state.tenantId + ":" + sig; }
  function readPlacementCache(sig) {
    var mem = state.placementCacheMem[sig];
    if (mem && parsePlacement(mem)) return mem;
    try {
      var raw = w.localStorage.getItem(placementCacheKey(sig));
      if (!raw) return "";
      var obj = JSON.parse(raw);
      if (obj && parsePlacement(obj.p)) { state.placementCacheMem[sig] = obj.p; return obj.p; }
    } catch (e) {}
    return "";
  }
  function writePlacementCache(sig, placement) {
    if (!parsePlacement(placement)) return;
    state.placementCacheMem[sig] = placement;
    try { w.localStorage.setItem(placementCacheKey(sig), JSON.stringify({ p: placement, t: Date.now() })); } catch (e) {}
  }
  function cornerOrder() {
    // Right side always beats left side; bottom beats top on the same side.
    return ["bottom-right", "top-right", "bottom-left", "top-left"];
  }
  function cornerBox(corner, layout) {
    var s = layout.fabSize, vw = layout.viewport.w, vh = layout.viewport.h;
    return {
      x: cornerIsRight(corner) ? Math.max(0, vw - s - 16) : 16,
      y: cornerIsTop(corner) ? 16 : Math.max(0, vh - s - 16),
      w: s, h: s
    };
  }
  function overlapArea(a, b) {
    var x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    var y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return x * y;
  }
  function regionWeight(r) {
    var anchored = r.pos === "fixed" || r.pos === "sticky";
    var dialog = r.role === "dialog" || r.role === "alertdialog" || r.tag === "dialog";
    if (!anchored && !dialog) return 0;
    return dialog ? 5 : 4;
  }
  function controlWeight(c) {
    return c.pos === "fixed" || c.pos === "sticky" ? 5 : 0;
  }
  function boxRisk(box, layout) {
    var fabArea = Math.max(1, layout.fabSize * layout.fabSize), risk = 0;
    for (var r = 0; r < layout.regions.length; r++) {
      var rw = regionWeight(layout.regions[r]);
      if (rw <= 0) continue;
      var rr = overlapArea(box, layout.regions[r]) / fabArea;
      if (rr > 0.01) risk += rr * rw;
    }
    for (var c = 0; c < layout.controls.length; c++) {
      var cw = controlWeight(layout.controls[c]);
      if (cw <= 0) continue;
      var cr = overlapArea(box, layout.controls[c]) / fabArea;
      if (cr > 0.01) risk += cr * cw;
    }
    return risk;
  }
  function heuristicPlacement(layout) {
    var order = cornerOrder();
    var best = order[0], bestRisk = Infinity;
    for (var i = 0; i < order.length; i++) {
      var box = cornerBox(order[i], layout);
      var risk = boxRisk(box, layout);
      if (risk < bestRisk - 1e-9) { bestRisk = risk; best = order[i]; }
    }
    return best;
  }
  function canonicalPlacement(placement) {
    var p = parsePlacement(placement);
    return p ? p.corner : "";
  }
  function applyPlacementToLauncher(placement, animate) {
    var el = state.launcher;
    var p = parsePlacement(placement);
    if (!el || !p) return;
    state.placement = p.corner;
    if (state.avatar) {
      try {
        state.avatar.setCorner(p.corner, { instant: !animate });
        applyCornerClasses(el, p.corner);
      } catch (e) {}
      return;
    }
    var first = animate && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    el.style.left = ""; el.style.top = ""; el.style.right = ""; el.style.bottom = "";
    applyCornerClasses(el, p.corner);
    if (first && typeof el.animate === "function") {
      var last = el.getBoundingClientRect();
      var dx = first.left - last.left, dy = first.top - last.top;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        try { el.animate([{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "translate(0px,0px)" }], { duration: 420, easing: "cubic-bezier(.22,.8,.25,1)" }); } catch (e) {}
      }
    }
  }
  function finishPlacement(placement, kind, seq) {
    if (state.destroyed || seq !== state.placementSeq || !state.smartEnabled) return;
    if (state.activeRouteRule) { state.placementHiding = false; applyPlacementVisibility(); return; }
    var chosen = canonicalPlacement(placement);
    if (!chosen) chosen = heuristicPlacement(capturePlacementLayout().layout);
    var old = activePlacement().placement;
    var animate = kind !== "initial" && state.smartMode !== "hide" && old !== chosen;
    state.placementResolved = true;
    state.placement = chosen;
    applyPlacementToLauncher(chosen, animate);
    state.placementHiding = false;
    syncLauncherLayout();
    if (state.open && state.avatar) { var perch = computePerch(); if (perch) state.avatar.setPerch(perch); }
    if (kind === "initial") { state.helloPending = true; greetOnce(); }
    applyPlacementVisibility();
  }
  function scheduleSmartPlacement(kind) {
    if (state.destroyed || !state.smartEnabled) return;
    if (state.placementAbort) { try { state.placementAbort.abort(); } catch (e) {} state.placementAbort = null; }
    if (state.placementTimer) { clearTimeout(state.placementTimer); state.placementTimer = null; }
    if (state.placementLoadTimer) { clearTimeout(state.placementLoadTimer); state.placementLoadTimer = null; }
    var seq = ++state.placementSeq;
    var run = function () { if (seq === state.placementSeq) runSmartPlacement(kind, seq); };
    if (kind === "initial" && d.readyState !== "complete") {
      var fired = false;
      var go = function () {
        if (fired) return;
        fired = true;
        if (seq !== state.placementSeq) return;
        state.placementTimer = setTimeout(run, 160);
      };
      addWindowEventListener("load", go, { once: true });
      state.placementLoadTimer = setTimeout(go, 700);
    } else {
      state.placementTimer = setTimeout(run, kind === "initial" ? 140 : 230);
    }
  }
  function runSmartPlacement(kind, seq) {
    if (state.destroyed || seq !== state.placementSeq || !state.smartEnabled) return;
    if (state.activeRouteRule) { state.placementHiding = false; applyPlacementVisibility(); return; }
    var captured = capturePlacementLayout();
    var layout = captured.layout;
    var sig = placementSignature(captured);
    var cached = readPlacementCache(sig);
    if (cached) { finishPlacement(cached, kind, seq); return; }
    var fallback = heuristicPlacement(layout);
    if (!state.placementToken) { finishPlacement(fallback, kind, seq); return; }
    var ctrl = null;
    try { ctrl = new w.AbortController(); } catch (e) {}
    state.placementAbort = ctrl;
    var done = false;
    var to = setTimeout(function () {
      if (done) return;
      done = true;
      if (state.placementAbort === ctrl) state.placementAbort = null;
      if (seq === state.placementSeq && state.smartEnabled) finishPlacement(fallback, kind, seq);
    }, 3400);
    function complete(placement, ok) {
      if (done) return;
      done = true;
      clearTimeout(to);
      if (state.placementAbort === ctrl) state.placementAbort = null;
      if (seq !== state.placementSeq || !state.smartEnabled) return;
      var parsed = parsePlacement(placement);
      var chosen = parsed ? canonicalPlacement(placement) : fallback;
      if (ok) writePlacementCache(sig, chosen);
      finishPlacement(chosen, kind, seq);
    }
    var requestBody = { tenantId: state.tenantId, token: state.placementToken, preferredSide: smartPreferredSide(), path: captured.path, title: captured.title, layout: layout };
    try {
      fetch(state.base + "/api/widget/placement", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
        body: JSON.stringify(requestBody), signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        if (!res || !res.ok) throw new Error("placement request failed");
        return res.json();
      }).then(function (data) {
        if (data) complete(data.placement, true); else complete(fallback, false);
      }).catch(function () {
        if (done) return;
        done = true;
        clearTimeout(to);
        if (state.placementAbort === ctrl) state.placementAbort = null;
        if (seq === state.placementSeq && state.smartEnabled) finishPlacement(fallback, kind, seq);
      });
    } catch (e) {
      done = true;
      clearTimeout(to);
      finishPlacement(fallback, kind, seq);
    }
  }
  function placementPathKey() {
    var path = (w.location.pathname || "/") + (w.location.search || "");
    var hash = w.location.hash || "";
    if (hash.indexOf("#/") === 0 || hash.indexOf("#!") === 0) path += hash;
    return path;
  }
  function applyActiveRouteRule(kind) {
    if (state.destroyed) return;
    var rule = state.activeRouteRule;
    if (rule && rule.hidden) {
      cancelSmartPlacementRun();
      state.placementHiding = false;
      state.routeHidden = true;
      applyRouteOffsetVars(null);
      if (state.open) setOpen(false);
      if (state.host) state.host.style.setProperty("display", "none", "important");
      applyPlacementVisibility();
      return;
    }
    state.routeHidden = false;
    if (state.host) state.host.style.setProperty("display", "block", "important");
    applyRouteOffsetVars(rule || null);
    if (rule) {
      cancelSmartPlacementRun();
      state.placementResolved = true;
      state.placementHiding = false;
      state.placement = rule.corner;
      if (state.avatar) state.avatar.setMargins({ x: rule.marginX, y: rule.marginY }, { instant: true });
      applyPlacementToLauncher(rule.corner, false);
      syncLauncherLayout();
      if (state.open && state.avatar) {
        var perch = computePerch();
        if (perch) state.avatar.setPerch(perch);
      }
      applyPlacementVisibility();
      return;
    }
    if (state.smartEnabled) {
      if (state.avatar) state.avatar.setMargins(null, { instant: kind === "initial" });
      if (state.smartMode === "hide") {
        state.placementHiding = true;
        applyPlacementVisibility();
      }
      scheduleSmartPlacement(kind);
      return;
    }
    cancelSmartPlacementRun();
    state.placementResolved = false;
    state.placementHiding = false;
    if (state.avatar) state.avatar.setMargins(null, { instant: true });
    applyPlacementToLauncher(baseCorner(), false);
    syncLauncherLayout();
    applyPlacementVisibility();
  }
  function handleRouteChange(force) {
    if (state.destroyed) return;
    var path = placementPathKey();
    if (!force && path === state.placementLastPath) return;
    state.placementLastPath = path;
    var prevRule = state.activeRouteRule;
    var nextRule = findActiveRouteRule();
    state.activeRouteRule = nextRule;
    if (nextRule || prevRule) {
      if (nextRule !== prevRule) {
        applyActiveRouteRule("route");
        return;
      }
      if (nextRule) return;
    }
    if (!state.smartEnabled) return;
    if (state.smartMode === "hide") {
      state.placementHiding = true;
      applyPlacementVisibility();
    }
    scheduleSmartPlacement("route");
  }
  function scheduleRouteReevaluate() {
    if (state.routeResizeTimer) clearTimeout(state.routeResizeTimer);
    state.routeResizeTimer = setTimeout(function () {
      state.routeResizeTimer = null;
      handleRouteChange(true);
    }, 120);
  }
  function hookPlacementHistory() {
    if (state.destroyed || state.placementHistoryHooked) return;
    state.placementHistoryHooked = true;
    state.placementLastPath = placementPathKey();
    var restores = [];
    try {
      var wrap = function (name) {
        var orig = w.history && w.history[name];
        if (typeof orig !== "function") return;
        var wrapped = function () {
          var ret = orig.apply(this, arguments);
          setTimeout(handleRouteChange, 0);
          return ret;
        };
        w.history[name] = wrapped;
        restores.push(function () {
          try { if (w.history && w.history[name] === wrapped) w.history[name] = orig; } catch (e) {}
        });
      };
      wrap("pushState");
      wrap("replaceState");
    } catch (e) {}
    var onHistoryPop = function () { setTimeout(handleRouteChange, 0); };
    var onHistoryHash = function () { setTimeout(handleRouteChange, 0); };
    try {
      w.addEventListener("popstate", onHistoryPop);
      w.addEventListener("hashchange", onHistoryHash);
    } catch (e) {}
    placementHistoryCleanup = function () {
      for (var i = 0; i < restores.length; i++) restores[i]();
      try { w.removeEventListener("popstate", onHistoryPop); } catch (e) {}
      try { w.removeEventListener("hashchange", onHistoryHash); } catch (e) {}
      state.placementHistoryHooked = false;
    };
  }

  function applyRemoteConfig(cfg) {
    if (state.destroyed) return false;
    if (!isValidWidgetConfig(cfg)) return false;
    state.appearanceReady = true;
    var changed = false;
    if (LAUNCHER_STYLES[cfg.launcherStyle] && cfg.launcherStyle !== state.launcherStyle) { state.launcherStyle = cfg.launcherStyle; changed = true; }
    if (cfg.launcherSize !== undefined) {
      var nextLauncherSize = normalizeLauncherSize(cfg.launcherSize);
      if (nextLauncherSize !== state.launcherSize) { state.launcherSize = nextLauncherSize; changed = true; }
    }
    if (typeof cfg.accentColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(cfg.accentColor) && cfg.accentColor !== state.accentColor) { state.accentColor = cfg.accentColor; changed = true; }
    if (!state.positionFromInit) {
      if ((cfg.position === "left" || cfg.position === "right") && cfg.position !== state.position) { state.position = cfg.position; changed = true; }
      if (typeof cfg.positionExplicit === "boolean") state.positionExplicit = cfg.positionExplicit;
    }
    if (typeof cfg.logoUrl === "string") { var lu = /^(https:\/\/|data:image\/)/.test(cfg.logoUrl) ? cfg.logoUrl.slice(0, 2000) : ""; if (lu !== state.logoUrl) { state.logoUrl = lu; changed = true; } }
    if (typeof cfg.bubbleText === "string") { var bt = cfg.bubbleText.slice(0, 80); if (bt !== state.bubbleText) { state.bubbleText = bt; changed = true; } }
    if (typeof cfg.bubbleBaseTimeoutMs === "number" && isFinite(cfg.bubbleBaseTimeoutMs)) {
      state.bubbleBaseTimeoutMs = Math.max(1000, Math.min(30000, Math.round(cfg.bubbleBaseTimeoutMs)));
    }
    if (typeof cfg.bubbleSmartTimeout === "boolean") state.bubbleSmartTimeout = cfg.bubbleSmartTimeout;
    if (typeof cfg.language === "string") state.language = cfg.language.slice(0, 16) || "fa";
    if (typeof cfg.fontFamily === "string" && safeFontFamily(cfg.fontFamily)) {
      state.fontFamily = safeFontFamily(cfg.fontFamily);
    }
    if (typeof cfg.fontUrl === "string" && safeFontUrl(cfg.fontUrl)) {
      state.fontUrl = safeFontUrl(cfg.fontUrl);
    }
    applyWidgetFont();
    var nextIdentityEnabled = cfg.identityEnabled === true;
    var nextIdentityEndpoint = typeof cfg.identityEndpoint === "string" && /^\/api\/botler(?:\/[A-Za-z0-9_-]{1,80})+$/.test(cfg.identityEndpoint) ? cfg.identityEndpoint : "";
    if (nextIdentityEnabled && nextIdentityEndpoint) {
      state.identityEnabled = true;
      state.identityEndpoint = nextIdentityEndpoint;
      if (!state.identityChecked) refreshIdentityToken();
    } else {
      state.identityEnabled = false;
      state.identityEndpoint = "";
    }
    if (cfg.capabilities && typeof cfg.capabilities.voiceInputEnabled === "boolean") state.voiceAllowed = cfg.capabilities.voiceInputEnabled;
    var chatterCfg = cfg.aiChatter && typeof cfg.aiChatter === "object" ? cfg.aiChatter : null;
    var nextChatterEnabled = !!(chatterCfg && chatterCfg.enabled === true);
    if (chatterCfg && typeof chatterCfg.cooldownSec === "number" && isFinite(chatterCfg.cooldownSec)) {
      state.chatterCooldownMs = Math.max(15000, Math.min(600000, Math.round(chatterCfg.cooldownSec * 1000)));
    }
    var chatterToggled = nextChatterEnabled !== state.aiChatterEnabled;
    state.aiChatterEnabled = nextChatterEnabled;
    if (!nextChatterEnabled) {
      state.chatterSeq++;
      state.chatterLines = [];
      state.chatterLoading = false;
      state.chatterLoaded = false;
      if (state.avatar && typeof state.avatar.setChatterLines === "function") state.avatar.setChatterLines([]);
    } else if (chatterToggled || !state.chatterLoaded) {
      requestChatterLines();
    }
    if (cfg.avatar && typeof cfg.avatar === "object" && !Array.isArray(cfg.avatar)) {
      var nextAvatarSig = JSON.stringify(cfg.avatar);
      var prevAvatarSig = state.avatarConfig ? JSON.stringify(state.avatarConfig) : "";
      if (nextAvatarSig !== prevAvatarSig) { state.avatarConfig = cfg.avatar; changed = true; }
    }
    if (typeof cfg.assistantName === "string" && cfg.assistantName.trim()) {
      var nextAssistantName = cfg.assistantName.trim().slice(0, 80);
      if (nextAssistantName !== state.assistantName) {
        state.assistantName = nextAssistantName;
        if (state.launcherStyle === "mascot") changed = true;
      }
    }
    var prevAvatarAsset = state.avatarAsset;
    if (typeof cfg.avatarAsset === "string" && /^\/widget-avatar-[a-f0-9]{10}\.js$/.test(cfg.avatarAsset)) state.avatarAsset = cfg.avatarAsset;
    else if (state.launcherStyle === "mascot" && !state.avatar) state.avatarAsset = "";
    if (state.avatarAsset !== prevAvatarAsset) changed = true;
    state.smartEnabled = cfg.smartPlacementEnabled === true;
    state.smartMode = cfg.smartPlacementMode === "hide" ? "hide" : "smooth";
    state.placementToken = typeof cfg.placementToken === "string" && cfg.placementToken.length < 1400 ? cfg.placementToken : "";
    state.routeRules = sanitizeRouteRules(cfg.routeRules);
    state.routeConfigLoaded = true;
    state.activeRouteRule = findActiveRouteRule();
    var routeRule = state.activeRouteRule;
    applyRouteOffsetVars(routeRule && !routeRule.hidden ? routeRule : null);
    var oldPlacement = activePlacement().placement;
    if (routeRule && !routeRule.hidden) {
      cancelSmartPlacementRun();
      state.placementResolved = true;
      state.placementHiding = false;
      state.placement = routeRule.corner;
      if (oldPlacement !== state.placement) changed = true;
    } else if (routeRule && routeRule.hidden) {
      cancelSmartPlacementRun();
      state.placementResolved = false;
      state.placementHiding = false;
      state.placement = baseCorner();
    } else {
      if (!state.smartEnabled || !state.placementResolved) state.placement = baseCorner();
      if (!state.smartEnabled) {
        state.placementHiding = false;
        cancelSmartPlacementRun();
        if (oldPlacement !== state.placement) changed = true;
      }
    }
    if (state.launcherStyle === "mascot" && !state.avatarAsset && !state.avatar) {
      state.avatarAsset = FALLBACK_AVATAR_ASSET;
      changed = true;
    }
    if (state.panel) {
      state.panel.classList.toggle("right", placementIsRight(activePlacement()));
      state.panel.classList.toggle("open", !!state.open);
      syncPanelSkeletonAccent();
    }
    if (changed || !state.launcher) {
      remountLauncher();
    } else {
      var txt = state.launcher && state.launcher.querySelector(".txt");
      if (txt) txt.textContent = defaultBubbleText();
      if (state.launcher) state.launcher.setAttribute("aria-label", launcherLabel());
      syncLauncherLayout();
      if (state.launcherStyle === "mascot" && !state.avatar && state.avatarAsset) {
        if (w.BotlerAvatar && w.BotlerAvatar.mount) mountMascot();
        else loadAvatarRuntime();
      }
    }
    applyActiveRouteRule("initial");
    if (state.pendingOpen) { state.pendingOpen = false; setOpen(true); }
    return true;
  }
  function fetchWidgetConfig() {
    if (state.destroyed || state.configLoaded || state.configInflight || !state.tenantId) return;
    if (state.configRetryTimer) { clearTimeout(state.configRetryTimer); state.configRetryTimer = null; }
    state.configInflight = true;
    var settled = false;
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    state.configAbort = controller;
    var timeoutId = setTimeout(function () {
      if (controller) { try { controller.abort(); } catch (e) {} }
    }, CONFIG_REQUEST_TIMEOUT_MS);
    var finish = function (ok, permanent) {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      state.configInflight = false;
      if (state.configAbort === controller) state.configAbort = null;
      if (state.destroyed || state.configLoaded) return;
      if (ok) {
        state.configLoaded = true;
        state.configAttempt = 0;
        return;
      }
      if (permanent) return;
      var delay = retryDelayMs(state.configAttempt++);
      if (state.configRetryTimer) clearTimeout(state.configRetryTimer);
      state.configRetryTimer = setTimeout(function () {
        state.configRetryTimer = null;
        fetchWidgetConfig();
      }, delay);
    };
    try {
      var opts = {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
        body: JSON.stringify({ tenantId: state.tenantId })
      };
      if (controller) opts.signal = controller.signal;
      fetch(state.base + "/api/widget/config", opts).then(function (res) {
        if (!res) { finish(false, false); return; }
        if (res.status === 400 || res.status === 403 || res.status === 404) { finish(false, true); return; }
        if (!res.ok) { finish(false, false); return; }
        return res.json().then(function (cfg) {
          if (state.destroyed) { finish(false, true); return; }
          if (!isValidWidgetConfig(cfg) || !applyRemoteConfig(cfg)) { finish(false, false); return; }
          finish(true, false);
        }, function () { finish(false, false); });
      }, function () { finish(false, false); });
    } catch (e) { finish(false, false); }
  }
  function onLoaderResize() {
    if (state.destroyed) return;
    if (state.routeRules && state.routeRules.length && state.routeConfigLoaded) scheduleRouteReevaluate();
    var prevW = state.stableViewportW, prevH = state.stableViewportH;
    var vp = detectStableViewport();
    var significant = vp.w !== prevW || Math.abs(vp.h - prevH) > 180;
    if (state.launcherStyle !== "mascot") {
      syncLauncherLayout();
      if (state.open) scheduleViewportRefresh(true);
      if (significant && state.smartEnabled && state.placementResolved && !state.activeRouteRule) {
        if (state.placementResizeTimer) clearTimeout(state.placementResizeTimer);
        state.placementResizeTimer = setTimeout(function () { state.placementHiding = false; scheduleSmartPlacement("route"); }, 260);
      }
      return;
    }
    var sz = mascotSize();
    if (sz !== state.avatarSize) remountLauncher();
    else {
      syncLauncherLayout();
      if (state.avatar) state.avatar.resize();
      if (state.open && state.avatar) {
        var perch = computePerch();
        if (perch) state.avatar.setPerch(perch);
      }
    }
    if (state.open) scheduleViewportRefresh(true);
    if (significant && state.smartEnabled && state.placementResolved && !state.activeRouteRule) {
      if (state.placementResizeTimer) clearTimeout(state.placementResizeTimer);
      state.placementResizeTimer = setTimeout(function () { scheduleSmartPlacement("route"); }, 260);
    }
  }

  function build() {
    if (state.destroyed || !state.tenantId || state.loaded) return;
    if (!d.body) {
      if (!state.waitingForBody) {
        state.waitingForBody = true;
        var retry = function () { state.waitingForBody = false; if (!state.destroyed) build(); };
        if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", retry, { once: true });
        else setTimeout(retry, 0);
      }
      return;
    }
    state.loaded = true;
    state.base = detectBase();
    var host = d.createElement("div");
    host.id = "ai-receptionist-host";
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
      ":host{all:initial}*{box-sizing:border-box;font-family:var(--botler-font,Vazirmatn,system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif)}" +
      ".scrim{position:fixed;inset:0;z-index:2147482975;background:rgba(2,6,23,.38);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .2s ease,visibility 0s linear .2s;touch-action:manipulation}" +
      ".scrim.open{opacity:1;visibility:visible;pointer-events:auto;transition:opacity .2s ease,visibility 0s linear 0s}" +
      ".scrim.motion{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}" +
      "@media (prefers-color-scheme:dark){.scrim{background:rgba(0,0,0,.55)}}" +
      ".launcher{position:fixed;bottom:calc(var(--b-fab-bottom,18px) + env(safe-area-inset-bottom,0px));left:calc(var(--b-fab-left,18px) + env(safe-area-inset-left,0px));z-index:2147482995;display:flex;align-items:center;gap:calc(8px * var(--b-scale,1));border:0;cursor:pointer;border-radius:9999px;padding:calc(10px * var(--b-scale,1)) calc(16px * var(--b-scale,1)) calc(10px * var(--b-scale,1)) calc(12px * var(--b-scale,1));min-height:calc(48px * var(--b-scale,1));color:#fff;font-weight:600;font-size:calc(13px * var(--b-scale,1));box-shadow:0 10px 30px rgba(0,0,0,.25);pointer-events:auto;transition:transform .18s ease;background:var(--b-accent);touch-action:none;user-select:none;-webkit-user-select:none}" +
      ".launcher.right{left:auto;right:calc(var(--b-fab-right,18px) + env(safe-area-inset-right,0px))}" +
      ".launcher.corner-top{bottom:auto;top:calc(var(--b-fab-top,18px) + env(safe-area-inset-top,0px))}" +
      ".launcher.b-place-wait,.launcher.b-open-hidden{visibility:hidden!important;opacity:0!important;pointer-events:none!important}" +
      ".launcher .icon{display:flex;align-items:center;justify-content:center;width:calc(26px * var(--b-scale,1));height:calc(26px * var(--b-scale,1));border-radius:9999px;background:rgba(255,255,255,.18)}" +
      ".launcher .icon svg{width:100%;height:100%}" +
      ".launcher .logo{width:calc(26px * var(--b-scale,1));height:calc(26px * var(--b-scale,1));border-radius:9999px;object-fit:cover}" +
      ".launcher:hover{transform:scale(1.04)}" +
      ".launcher.recording{background:#dc2626}" +
      ".launcher.speaking{box-shadow:0 0 0 4px rgba(16,185,129,.28),0 10px 30px rgba(0,0,0,.25)}" +
      ".launcher .txt{max-width:calc(150px * var(--b-scale,1));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".launcher.style-round{width:calc(56px * var(--b-scale,1));height:calc(56px * var(--b-scale,1));min-height:calc(56px * var(--b-scale,1));padding:0;justify-content:center;gap:0;border-radius:9999px}" +
      ".launcher.style-round .icon{width:calc(34px * var(--b-scale,1));height:calc(34px * var(--b-scale,1));background:transparent}" +
      ".launcher.style-round .icon svg{width:calc(24px * var(--b-scale,1));height:calc(24px * var(--b-scale,1))}" +
      ".launcher.style-round .logo{width:calc(56px * var(--b-scale,1));height:calc(56px * var(--b-scale,1));border-radius:9999px;object-fit:cover;background:rgba(255,255,255,.22)}" +
      ".launcher.style-round:hover{transform:translateY(-2px) scale(1.04)}" +
      ".launcher.style-logo{width:calc(56px * var(--b-scale,1));height:calc(56px * var(--b-scale,1));min-height:calc(56px * var(--b-scale,1));padding:0;justify-content:center;gap:0;background:transparent!important;box-shadow:none!important;color:#1f2937}" +
      ".launcher.style-logo:hover{transform:translateY(-2px) scale(1.05)}" +
      ".launcher.style-logo .logo{width:calc(52px * var(--b-scale,1));height:calc(52px * var(--b-scale,1));border-radius:calc(14px * var(--b-scale,1));object-fit:contain;filter:drop-shadow(0 8px 18px rgba(15,23,42,.22))}" +
      ".launcher.style-logo .icon{width:calc(48px * var(--b-scale,1));height:calc(48px * var(--b-scale,1));border-radius:calc(16px * var(--b-scale,1));background:#fff;color:#2a1b4a;border:1px solid rgba(42,27,74,.08);box-shadow:0 8px 24px rgba(42,27,74,.16)}" +
      ".launcher.style-logo .icon svg{width:calc(28px * var(--b-scale,1));height:calc(28px * var(--b-scale,1))}" +
      ".launcher.style-logo.recording .icon,.launcher.style-logo.recording .logo{filter:drop-shadow(0 0 12px rgba(220,38,38,.85))}" +
      ".launcher.style-round .txt,.launcher.style-logo .txt,.launcher.mascot .txt{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}" +
      ".launcher.mascot{display:block;width:112px;height:112px;min-height:0;padding:0;border-radius:50%;background:transparent!important;box-shadow:none!important;overflow:visible;transition:none}" +
      ".launcher.mascot:hover{transform:none}" +
      ".launcher.mascot.recording,.launcher.mascot.speaking{background:transparent!important;box-shadow:none!important}" +
      ".panel{position:fixed;bottom:calc(78px + env(safe-area-inset-bottom,0px));left:calc(18px + env(safe-area-inset-left,0px));width:min(390px,calc(100vw - 24px));height:min(620px,calc(100dvh - 104px));max-height:calc(100vh - 104px);z-index:2147482985;border-radius:18px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.28);border:1px solid rgba(0,0,0,.08);background:#fff;display:flex;flex-direction:column;visibility:hidden;pointer-events:none;contain:layout paint style}" +
      ".panel.right{left:auto;right:calc(18px + env(safe-area-inset-right,0px))}" +
      ".panel.open{visibility:visible;pointer-events:auto}" +
      ".panel iframe{width:100%;height:100%;border:0;display:block;background:#fff;opacity:0;visibility:hidden;transition:opacity .18s ease}" +
      ".panel.sk-ready iframe{opacity:1;visibility:visible}" +
      ".panel.opening iframe{visibility:hidden!important}" +
      ".panel-skeleton{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;background:#f6f5fa;color:#1f2937;direction:rtl;transition:opacity .18s ease,visibility 0s linear 0s}" +
      ".panel.sk-ready .panel-skeleton{opacity:0;visibility:hidden;pointer-events:none;transition:opacity .18s ease,visibility 0s linear .18s}" +
      ".p-sk-head{height:64px;flex:none;display:flex;align-items:center;gap:12px;padding:0 14px;background:var(--sk-accent,#d9dce6)}" +
      ".p-sk-avatar{width:38px;height:38px;border-radius:9999px;flex:none;background:rgba(255,255,255,.3);border:2px solid rgba(255,255,255,.3)}" +
      ".p-sk-headlines{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}" +
      ".p-sk-headlines i{display:block;height:8px;width:48%;border-radius:999px;background:rgba(255,255,255,.5)}" +
      ".p-sk-headlines i:last-child{width:34%;height:6px;opacity:.78}" +
      ".p-sk-headbtns{display:flex;gap:6px;flex:none}" +
      ".p-sk-headbtns i{display:block;width:22px;height:22px;border-radius:999px;background:rgba(255,255,255,.32)}" +
      ".p-sk-body{flex:1;min-height:0;padding:16px 14px;display:flex;flex-direction:column;gap:12px;background:#f6f5fa;overflow:hidden}" +
      ".p-sk-msg{display:flex}.p-sk-msg.end{justify-content:flex-end}.p-sk-msg.start{justify-content:flex-start}" +
      ".p-sk-bubble{display:block;height:54px;width:74%;border-radius:16px;border-top-right-radius:4px;background:#e8e5ef;animation:p-sk-pulse 1.5s ease-in-out infinite}" +
      ".p-sk-msg.start .p-sk-bubble{width:58%;height:42px;border-top-right-radius:16px;border-top-left-radius:4px;background:#eceaf3;animation-delay:.15s}" +
      ".p-sk-msg.end:nth-of-type(3) .p-sk-bubble{width:62%;height:50px;animation-delay:.3s}" +
      ".p-sk-chips{display:flex;justify-content:flex-end;gap:8px;margin-top:2px}" +
      ".p-sk-chips i{display:block;height:28px;width:78px;border-radius:999px;border:1px solid #e4e1ec;background:#fbfaff}" +
      ".p-sk-chips i:nth-child(2){width:64px}.p-sk-chips i:nth-child(3){width:70px}" +
      ".p-sk-compose{flex:none;display:flex;align-items:center;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid #eceaf3;background:#fff}" +
      ".p-sk-compose i{display:block;flex:none;border-radius:999px;background:#e8e5ef;animation:p-sk-pulse 1.5s ease-in-out infinite}" +
      ".p-sk-circle{width:26px;height:26px}.p-sk-input{flex:1;height:38px!important;border-radius:12px!important}.p-sk-send{width:36px;height:36px;background:var(--sk-accent,#d9dce6)!important}" +
      "@keyframes p-sk-pulse{0%,100%{opacity:1}50%{opacity:.52}}" +
      ".hud{position:fixed;bottom:calc(78px + env(safe-area-inset-bottom,0px));left:calc(18px + env(safe-area-inset-left,0px));width:min(22rem,calc(100vw - 24px));z-index:2147483000;border-radius:16px;border:1px solid rgba(0,0,0,.1);background:#fff;color:#0f172a;box-shadow:0 18px 50px rgba(0,0,0,.22);padding:12px;font-size:12px;line-height:1.7;pointer-events:auto;direction:rtl;text-align:right}" +
      ".hud.right{left:auto;right:calc(18px + env(safe-area-inset-right,0px))}" +
      ".hud:empty{display:none}" +
      ".hud-row{display:flex;align-items:flex-start;gap:8px}" +
      ".hud-title{font-weight:700;margin:0;display:flex;align-items:center;gap:6px}" +
      ".hud-hint{margin:4px 0 0;font-size:11px;color:#64748b}" +
      ".hud-transcript{margin:6px 0 0;padding:6px 8px;border-radius:10px;background:#f1f5f9;color:#0f172a;max-height:84px;overflow:hidden}" +
      ".hud-card{margin-top:8px;padding:8px 10px;border-radius:12px;border:1px solid #e2e8f0;background:#f8fafc}" +
      ".hud-card.warn{border-color:#f59e0b66;background:#fffbeb}" +
      ".hud-card.ok{border-color:#10b98155;background:#ecfdf5}" +
      ".hud-card.err{border-color:#ef444455;background:#fef2f2}" +
      ".hud-actions{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}" +
      ".hud-btn{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:8px;padding:5px 10px;font-size:11px;font-weight:600;cursor:pointer;font-family:inherit}" +
      ".hud-btn.primary{background:#0f172a;border-color:#0f172a;color:#fff}" +
      ".hud-btn:disabled{opacity:.5;cursor:default}" +
      ".hud-close{margin-left:auto;border:0;background:transparent;color:#64748b;cursor:pointer;font-size:14px;line-height:1;padding:2px 4px}" +
      ".dot{display:inline-block;width:8px;height:8px;border-radius:9999px;background:#2563eb}" +
      ".dot.rec{background:#dc2626;animation:hudpulse 1s infinite}" +
      "@keyframes hudpulse{0%,100%{opacity:1}50%{opacity:.35}}" +
      "@media (max-width:480px){.panel{left:8px;right:8px;width:auto;bottom:calc(74px + env(safe-area-inset-bottom,0px));height:calc(100dvh - 92px);max-height:none}.panel.right{left:8px;right:8px}.launcher.left{left:calc(var(--b-fab-left,12px) + env(safe-area-inset-left,0px))}.launcher.right{left:auto;right:calc(var(--b-fab-right,12px) + env(safe-area-inset-right,0px))}.launcher.corner-top{bottom:auto;top:calc(var(--b-fab-top,12px) + env(safe-area-inset-top,0px))}.hud{left:8px;right:8px;width:auto}.hud.right{left:8px;right:8px}}" +
      "@supports not (height:100dvh){.panel{max-height:calc(100vh - 104px)}}" +
      "@media (prefers-reduced-motion:reduce){.scrim{transition:none!important}.p-sk-bubble,.p-sk-compose i{animation:none!important}.panel iframe,.panel-skeleton{transition:none!important}}" +
      "@media print{.launcher,.panel,.hud,.bav-root,.scrim{display:none!important}}";
    shadow.appendChild(style);
    applyWidgetFont();

    var scrim = el("div", "scrim");
    scrim.setAttribute("data-botler-scrim", "1");
    scrim.setAttribute("aria-hidden", "true");
    scrim.addEventListener("click", function () { if (state.open) setOpen(false); });
    shadow.appendChild(scrim);
    state.scrim = scrim;

    var hud = el("div", "hud" + (state.position === "right" ? " right" : ""));
    hud.setAttribute("role", "status");
    hud.setAttribute("aria-live", "polite");
    shadow.appendChild(hud);
    state.hud = hud;
    renderHud();

    d.body.appendChild(host);
    var onVisibilityChange = function () {
      if (d.hidden) { cancelActiveHold(); flushWidgetEvents(); }
      else {
        if (!state.configLoaded) fetchWidgetConfig();
        if (state.identityEnabled && !isIdentityFresh()) refreshIdentityToken();
      }
    };
    addWindowEventListener("online", function () { if (!state.configLoaded) fetchWidgetConfig(); });
    addWindowEventListener("resize", onLoaderResize);
    addVisualViewportListener("resize", function () { scheduleViewportRefresh(true); });
    addVisualViewportListener("scroll", function () { scheduleViewportRefresh(false); });
    addWindowEventListener("blur", cancelActiveHold);
    addWindowEventListener("pagehide", flushWidgetEvents);
    addDocumentEventListener("visibilitychange", onVisibilityChange);
    addDocumentEventListener("keydown", function (ev) {
      if (!state.open || !ev) return;
      if ((ev.key === "Escape" || ev.key === "Esc") && !ev.defaultPrevented) setOpen(false);
    });
    if (state.identityTimer) clearInterval(state.identityTimer);
    state.identityTimer = setInterval(function () {
      if (!state.destroyed && state.identityEnabled && d.visibilityState !== "hidden") refreshIdentityToken();
    }, 45000);
    hookPlacementHistory();
    fetchWidgetConfig();

    try {
      fetch(state.base + "/api/widget/ping", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
        body: JSON.stringify({ tenantId: state.tenantId })
      }).catch(function () {});
    } catch (e) {}
  }

  function isMascotStyle() { return state.launcherStyle === "mascot"; }
  function avatarDragEnabled() {
    if (!isMascotStyle() || !state.avatar || !state.avatarConfig || state.open) return false;
    var inter = state.avatarConfig.interactions;
    return !!(inter && typeof inter === "object" && inter.drag === true);
  }
  function syncAvatarPhase(override) {
    if (!state.avatar) return;
    var phase = override || (state.assistantState ? state.assistantState.phase : "idle") || "idle";
    state.avatar.setPhase(phase);
  }
  function handleLauncherActivate() {
    if (state.assistantState && state.assistantState.phase === "speaking") {
      sendToIframe({ type: "assistant:stop-speaking" });
      return;
    }
    if (state.open) { setOpen(false); return; }
    setOpen(true);
  }
  function pointerTap() {
    trackWidgetEvent("launcher_click", { style: state.launcherStyle, action: isMascotStyle() && state.open ? "poke" : state.open ? "close" : "open" });
    if (isMascotStyle() && state.open) {
      if (state.avatar) state.avatar.poke();
      return;
    }
    handleLauncherActivate();
  }

  function onLauncherPointerDown(ev) {
    if (!ev || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    try { state.launcher.setPointerCapture(ev.pointerId); } catch (e) {}
    state.suppressClick = true;
    clearHoldTimer();
    if (isMascotStyle() && state.avatar) {
      state.avatar.unlockAudio();
      state.avatar.wake(true);
    }
    var now = Date.now();
    state.pttPointer = {
      id: ev.pointerId, x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, lt: now, st: now,
      holding: false, cancel: false, dragging: false
    };
    var pid = ev.pointerId;
    state.holdTimer = setTimeout(function () {
      state.holdTimer = null;
      var p = state.pttPointer;
      if (!p || p.id !== pid || p.cancel || p.dragging) return;
      if (state.assistantState && (state.assistantState.phase === "recording" || state.assistantState.phase === "transcribing")) return;
      p.holding = true;
      state.holdStart = Date.now();
      state.suppressClick = true;
      trackWidgetEvent("voice_hold", { style: state.launcherStyle });
      if (isMascotStyle() && state.avatar) state.avatar.setPhase("recording");
      beginPtt();
    }, state.holdMs);
  }

  function onLauncherPointerMove(ev) {
    var p = state.pttPointer;
    if (!p || p.id !== ev.pointerId) return;
    var dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (!p.holding && !p.dragging && !p.cancel && isMascotStyle() && avatarDragEnabled() && dist > 8) {
      clearHoldTimer();
      p.dragging = true;
      state.suppressClick = true;
      trackWidgetEvent("mascot_drag_start", { style: state.launcherStyle });
      if (state.avatar) {
        state.avatar.startDrag(p.x, p.y);
        state.avatar.moveDrag(ev.clientX, ev.clientY);
      }
      p.lx = ev.clientX; p.ly = ev.clientY;
      return;
    }
    if (p.dragging) {
      p.lx = ev.clientX; p.ly = ev.clientY;
      if (state.avatar) state.avatar.moveDrag(ev.clientX, ev.clientY);
      return;
    }
    if (p.cancel) return;
    if (dist > state.dragThreshold) {
      p.cancel = true;
      p.holding = false;
      p.dragging = false;
      clearHoldTimer();
      if (state.assistantState && (state.assistantState.phase === "recording" || state.assistantState.phase === "transcribing")) {
        sendToIframe({ type: "assistant:ptt-cancel" });
      }
      syncAvatarPhase();
    }
  }

  function onLauncherPointerUp(ev) {
    var p = state.pttPointer;
    state.pttPointer = null;
    clearHoldTimer();
    if (!p || p.id !== ev.pointerId) return;
    setTimeout(function () { if (!state.pttPointer) state.suppressClick = false; }, 400);
    if (p.dragging) {
      var ddx = ev.clientX - p.x, ddy = ev.clientY - p.y;
      var dragDist = Math.sqrt(ddx * ddx + ddy * ddy);
      var dragMs = Math.max(1, Date.now() - (p.st || Date.now()));
      var thrown = dragDist >= 120 || dragDist / dragMs >= 0.7;
      trackWidgetEvent(thrown ? "mascot_throw" : "mascot_drop", { distance: Math.round(dragDist), durationMs: dragMs, style: state.launcherStyle });
      if (state.avatar) {
        if (p.lx !== ev.clientX || p.ly !== ev.clientY) state.avatar.moveDrag(ev.clientX, ev.clientY);
        state.avatar.endDrag();
      }
      return;
    }
    if (p.holding) {
      if (!p.cancel) {
        if (state.pendingPtt === "start" && !state.widgetReady) {
          state.pendingPtt = null;
          if (state.pendingPttTimer) { clearTimeout(state.pendingPttTimer); state.pendingPttTimer = null; }
        } else {
          sendToIframe({ type: "assistant:ptt-stop" });
        }
      }
      syncAvatarPhase();
      return;
    }
    if (p.cancel) { syncAvatarPhase(); return; }
    pointerTap();
  }

  function onLauncherPointerCancel(ev) {
    var p = state.pttPointer;
    state.pttPointer = null;
    clearHoldTimer();
    setTimeout(function () { if (!state.pttPointer) state.suppressClick = false; }, 400);
    if (!p || p.id !== ev.pointerId) return;
    if (p.dragging) {
      if (state.avatar) state.avatar.cancelDrag();
      return;
    }
    if (p.holding) {
      p.holding = false;
      sendToIframe({ type: "assistant:ptt-cancel" });
    }
    syncAvatarPhase();
  }

  function clearHoldTimer() {
    if (state.holdTimer) { clearTimeout(state.holdTimer); state.holdTimer = null; }
  }
  function cancelActiveHold() {
    var p = state.pttPointer;
    if (!p) { clearHoldTimer(); return; }
    state.pttPointer = null;
    clearHoldTimer();
    if (p.dragging) { if (state.avatar) state.avatar.cancelDrag(); return; }
    if (p.holding) {
      p.holding = false;
      if (state.pendingPtt === "start" && !state.widgetReady) {
        state.pendingPtt = null;
        if (state.pendingPttTimer) { clearTimeout(state.pendingPttTimer); state.pendingPttTimer = null; }
      } else sendToIframe({ type: "assistant:ptt-cancel" });
    }
    syncAvatarPhase();
  }

  function beginPtt() {
    ensurePanel();
    state.pendingPtt = "start";
    if (state.widgetReady) flushPendingPtt();
    else {
      if (state.pendingPttTimer) clearTimeout(state.pendingPttTimer);
      state.pendingPttTimer = setTimeout(function () {
        if (state.pendingPtt === "start") {
          state.pendingPtt = null;
          localNotice("دستیار در دسترس نیست. دوباره تلاش کنید.", "error");
          if (state.avatar) state.avatar.setPhase("idle");
        }
      }, 4000);
    }
  }

  function flushPendingPtt() {
    if (state.pendingPttTimer) { clearTimeout(state.pendingPttTimer); state.pendingPttTimer = null; }
    var action = state.pendingPtt;
    state.pendingPtt = null;
    if (action === "start") sendToIframe({ type: "assistant:ptt-start" });
  }

  function localNotice(message, tone) {
    state.assistantState = { phase: "idle", notice: { message: message, tone: tone || "info", canUndo: false } };
    updateLauncherVisual();
    renderHud();
    setTimeout(function () {
      if (state.assistantState && state.assistantState.notice && state.assistantState.notice.message === message) {
        state.assistantState = null;
        updateLauncherVisual();
        renderHud();
      }
    }, 8000);
  }

  var PANEL_SKELETON_HTML =
    '<div class="p-sk-head"><span class="p-sk-avatar"></span><span class="p-sk-headlines"><i></i><i></i></span><span class="p-sk-headbtns"><i></i><i></i></span></div>' +
    '<div class="p-sk-body">' +
      '<div class="p-sk-msg end"><span class="p-sk-bubble"></span></div>' +
      '<div class="p-sk-msg start"><span class="p-sk-bubble"></span></div>' +
      '<div class="p-sk-msg end"><span class="p-sk-bubble"></span></div>' +
      '<div class="p-sk-chips"><i></i><i></i><i></i></div>' +
    '</div>' +
    '<div class="p-sk-compose"><i class="p-sk-circle"></i><i class="p-sk-circle"></i><span class="p-sk-input"></span><i class="p-sk-send"></i></div>';
  function syncPanelSkeletonAccent() {
    if (!state.panel) return;
    var sk = state.panel.querySelector(".panel-skeleton");
    if (sk) sk.style.setProperty("--sk-accent", state.accentColor);
  }
  function startPanelIframe() {
    if (!state.iframe || state.panelIframeStarted || !state.panelIframeSrc) return;
    state.panelIframeStarted = true;
    state.iframe.src = state.panelIframeSrc;
  }
  function markPanelReady() {
    if (state.panelReadyTimer) { clearTimeout(state.panelReadyTimer); state.panelReadyTimer = null; }
    if (state.panelOpening) { state.panelReadyPending = true; return; }
    if (state.panel) state.panel.classList.add("sk-ready");
  }
  function cancelPanelOpening() {
    if (state.panelOpeningTimer) { clearTimeout(state.panelOpeningTimer); state.panelOpeningTimer = null; }
    if (state.panelOpening) {
      state.panelOpening = false;
      if (state.panel) state.panel.classList.remove("opening");
    }
    if (state.panelReadyPending) {
      state.panelReadyPending = false;
      markPanelReady();
    }
  }
  function finishPanelOpening() {
    state.panelOpeningTimer = null;
    state.panelOpening = false;
    if (state.panel) state.panel.classList.remove("opening");
    if (!state.open) return;
    startPanelIframe();
    if (state.panelReadyPending) {
      state.panelReadyPending = false;
      markPanelReady();
    }
  }
  function holdPanelForMascot(ms) {
    if (!state.panel) return;
    if (state.panelOpeningTimer) clearTimeout(state.panelOpeningTimer);
    state.panelOpening = true;
    state.panel.classList.add("opening");
    state.panelOpeningTimer = setTimeout(function () {
      finishPanelOpening();
    }, ms);
  }
  function isReducedMotion() {
    try { return !!(w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function mascotHopHoldMs(perch) {
    if (!state.avatar || !perch || typeof state.avatar.getState !== "function") return 0;
    var st = state.avatar.getState();
    if (!st) return 0;
    var dx = perch.x - st.x, dy = perch.y - st.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1) return 0;
    if (isReducedMotion()) return 80;
    var dur = Math.max(0.54, Math.min(0.9, 0.5 + dist / 2400));
    return Math.ceil(dur * 1000) + 50;
  }
  function setScrimMotion(on, ms) {
    if (!state.scrim) return;
    if (state.scrimMotionTimer) { clearTimeout(state.scrimMotionTimer); state.scrimMotionTimer = null; }
    state.scrim.classList.toggle("motion", !!on);
    if (on && ms > 0) {
      state.scrimMotionTimer = setTimeout(function () {
        state.scrimMotionTimer = null;
        if (state.scrim) state.scrim.classList.remove("motion");
      }, ms);
    }
  }

  function ensurePanel(deferIframe) {
    if (state.panel) return;
    var panel = d.createElement("div");
    panel.className = "panel" + (placementIsRight(activePlacement()) ? " right" : "");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "گفتگوی منشی هوشمند");
    var skeleton = d.createElement("div");
    skeleton.className = "panel-skeleton";
    skeleton.setAttribute("aria-hidden", "true");
    skeleton.innerHTML = PANEL_SKELETON_HTML;
    skeleton.style.setProperty("--sk-accent", state.accentColor);
    var iframe = d.createElement("iframe");
    iframe.title = "منشی هوشمند";
    iframe.setAttribute("allow", "microphone; clipboard-write");
    var frameSrc = state.base + "/?embed=1&tenantId=" + encodeURIComponent(state.tenantId) + "&accent=" + encodeURIComponent(state.accentColor);
    if (state.fontFamily) frameSrc += "&font=" + encodeURIComponent(state.fontFamily);
    if (state.fontUrl) frameSrc += "&fontUrl=" + encodeURIComponent(state.fontUrl);
    var hashParts = [];
    if (state.identityChecked) hashParts.push("identityChecked=1");
    if (state.identityToken) hashParts.push("identity=" + encodeURIComponent(state.identityToken));
    if (hashParts.length) frameSrc += "#" + hashParts.join("&");
    state.panelIframeSrc = frameSrc;
    state.panelIframeStarted = false;
    iframe.addEventListener("load", function () {
      if (state.destroyed || state.panelReadyTimer) return;
      if (state.panel && state.panel.classList.contains("sk-ready")) return;
      state.panelReadyTimer = setTimeout(function () {
        state.panelReadyTimer = null;
        markPanelReady();
      }, 8000);
    });
    panel.appendChild(skeleton);
    panel.appendChild(iframe);
    state.shadow.appendChild(panel);
    state.panel = panel;
    state.iframe = iframe;
    state.widgetReady = false;
    syncLauncherLayout();
    if (!deferIframe) startPanelIframe();
  }

  function setOpen(open, skipIdentityWait) {
    if (state.destroyed) return;
    if (!state.host) { state.pendingOpen = open; return; }
    if (open && !state.appearanceReady) { state.pendingOpen = true; return; }
    if (open && !skipIdentityWait && state.identityEnabled && state.identityEndpoint && !state.panel && !isIdentityFresh()) {
      refreshIdentityToken().then(function () { setOpen(true, true); });
      return;
    }
    var wasOpen = state.open;
    var isMascot = state.launcherStyle === "mascot";
    var deferIframe = open && !wasOpen && isMascot && !!state.avatar && !(state.panel && state.panel.classList.contains("sk-ready"));
    if (open) ensurePanel(deferIframe);
    state.open = open;
    if (!open) {
      state.keyboardOpen = false;
      cancelPanelOpening();
      if (isMascot) setScrimMotion(true, 300);
    }
    if (wasOpen !== open) trackWidgetEvent(open ? "widget_open" : "widget_close", { style: state.launcherStyle });
    if (state.scrim) state.scrim.classList.toggle("open", open);
    if (open) lockPageScroll(); else unlockPageScroll();
    if (state.panel) {
      state.panel.classList.toggle("open", open);
      if (open) state.panel.setAttribute("aria-modal", "true");
      else state.panel.removeAttribute("aria-modal");
    }
    if (state.launcher) state.launcher.setAttribute("aria-expanded", open ? "true" : "false");
    if (state.avatar) {
      if (open) {
        syncLauncherLayout();
        var perch = computePerch();
        var holdMs = (!wasOpen && isMascot) ? mascotHopHoldMs(perch) : 0;
        if (perch) state.avatar.setPerch(perch);
        state.avatar.setOpen(true);
        if (!wasOpen) {
          if (holdMs > 0) {
            setScrimMotion(true, holdMs);
            if (state.panel && !state.panel.classList.contains("sk-ready")) holdPanelForMascot(holdMs);
          } else {
            startPanelIframe();
          }
        }
        if (!state.greeted && typeof state.avatar.hello === "function") { state.greeted = true; state.helloShown = true; state.avatar.hello(); }
      } else {
        state.avatar.setOpen(false);
        state.avatar.setPerch(null);
      }
    }
    syncLauncherLayout();
    renderHud();
  }
  function toggle() { setOpen(!state.open); }

  function onCloseMessage(ev) {
    if (state.destroyed) return;
    if (!ev || !ev.data) return;
    if (ev.origin && state.base && ev.origin !== state.base) return;
    if (ev.data.type === "ai-receptionist:close") { setOpen(false); return; }
    if (ev.data.type === "ai-receptionist:input-focus") {
      state.keyboardOpen = !!ev.data.focused;
      if (state.open) scheduleViewportRefresh(true);
    }
  }
  addWindowEventListener("message", onCloseMessage);

  function baseOrigin() {
    try {
      var a = d.createElement("a");
      a.href = state.base;
      return a.origin || (a.protocol + "//" + a.host);
    } catch (e) { return state.base; }
  }

  // ── Visible-page capture (text + structured DOM snapshot) ────────────────
  function normalizeText(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function truncateText(s, max) { s = String(s || ""); return s.length <= max ? s : s.slice(0, max - 1).replace(/\s+$/, "") + "…"; }
  function escapeHtml(s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function escapeAttr(s) { return escapeHtml(s).replace(/"/g, "&quot;"); }
  function intersects(r, vw, vh) { return !!r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw; }
  function isSensitiveInput(el) { return el && el.tagName === "INPUT" && SENSITIVE_TYPES[String(el.type || "").toLowerCase()] === 1; }
  function isExcludedEl(el) { try { return !!(el && el.closest && el.closest(EXCLUDED_SELECTOR)); } catch (e) { return false; } }
  function styleHidden(el) {
    try {
      var cs = w.getComputedStyle(el);
      return cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse" || cs.opacity === "0";
    } catch (e) { return false; }
  }

  function captureVisibleContext(maxChars) {
    if (!d.body) return null;
    var vw = w.innerWidth || d.documentElement.clientWidth || 0;
    var vh = w.innerHeight || d.documentElement.clientHeight || 0;
    if (vw < 10 || vh < 10) return null;
    var MAX_TEXT = maxChars || 6000;
    var parts = [];
    var seen = {};
    var total = 0;
    var visited = 0;
    var styleCache = typeof WeakMap !== "undefined" ? new WeakMap() : null;
    function hiddenStyle(el) {
      if (!w.getComputedStyle) return false;
      var cs = styleCache ? styleCache.get(el) : null;
      if (!cs) {
        try { cs = w.getComputedStyle(el); } catch (e) { cs = null; }
        if (styleCache && cs) styleCache.set(el, cs);
      }
      return !!(cs && (cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse" || cs.opacity === "0"));
    }
    function push(txt) {
      var clean = normalizeText(txt);
      if (!clean || seen[clean]) return;
      if (total + clean.length + 1 > MAX_TEXT) return;
      seen[clean] = 1;
      parts.push(clean);
      total += clean.length + 1;
    }
    var walker = d.createTreeWalker(d.body, 4, null, false);
    var node = null;
    while ((node = walker.nextNode()) && visited < 4000 && total < MAX_TEXT) {
      visited++;
      var raw = node.nodeValue || "";
      if (!raw || !/\S/.test(raw)) continue;
      var pel = node.parentElement;
      if (!pel) continue;
      var ptag = pel.tagName ? pel.tagName.toUpperCase() : "";
      if (ptag === "SCRIPT" || ptag === "STYLE" || ptag === "NOSCRIPT" || ptag === "TEMPLATE" || ptag === "SVG" || ptag === "CANVAS" || ptag === "IFRAME" || ptag === "OBJECT") continue;
      var elem = pel, skip = false;
      while (elem && elem !== d.body) {
        var etag = elem.tagName ? elem.tagName.toUpperCase() : "";
        if (etag === "SCRIPT" || etag === "STYLE" || etag === "NOSCRIPT" || etag === "TEMPLATE" || etag === "SVG") { skip = true; break; }
        if (elem.id === "ai-receptionist-host" || elem.hidden || elem.getAttribute("aria-hidden") === "true" || elem.getAttribute("contenteditable") === "true" || elem.hasAttribute("data-assistant-ignore") || elem.hasAttribute("data-botler-widget")) { skip = true; break; }
        elem = elem.parentElement;
      }
      if (skip) continue;
      var rect = pel.getBoundingClientRect();
      if (!intersects(rect, vw, vh)) continue;
      if (hiddenStyle(pel)) continue;
      if (rect.top < 0 || rect.bottom > vh) {
        try {
          var range = d.createRange();
          range.selectNodeContents(node);
          if (!intersects(range.getBoundingClientRect(), vw, vh)) continue;
        } catch (e) {}
      }
      push(raw);
    }
    // Visible form field values (never password/file/hidden).
    if (total < MAX_TEXT) {
      var fields = d.querySelectorAll("input, textarea, select");
      for (var fi = 0; fi < fields.length && total < MAX_TEXT; fi++) {
        var f = fields[fi];
        if (isExcludedEl(f) || isSensitiveInput(f)) continue;
        var ftag = f.tagName.toUpperCase();
        if (ftag === "INPUT") {
          var ftype = String(f.type || "").toLowerCase();
          if (ftype === "checkbox" || ftype === "radio" || ftype === "submit" || ftype === "button" || ftype === "image") continue;
          if (!String(f.value || "").trim()) continue;
        } else if (!String(f.value || "").trim()) continue;
        var fr = f.getBoundingClientRect();
        if (!intersects(fr, vw, vh) || hiddenStyle(f)) continue;
        var flabel = f.getAttribute("aria-label") || f.getAttribute("placeholder") || f.name || f.id || "field";
        var fvalue = ftag === "SELECT" ? (f.selectedOptions && f.selectedOptions[0] ? f.selectedOptions[0].textContent : f.value) : f.value;
        push("Form field (" + normalizeText(flabel) + "): " + fvalue);
      }
    }
    var text = parts.join(" ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
    if (text.length < 20) return null;
    var title = (d.title || "").replace(/\s+/g, " ").trim().slice(0, 200);
    var href = "";
    try { href = w.location.href; } catch (e) {}
    if (!href) return null;
    return { url: href, title: title, text: text };
  }

  function buildAttrs(el, tag, includeValue) {
    var attrs = [], seen = {};
    function push(name, value) {
      if (!value) return;
      var safe = name.toLowerCase();
      if (seen[safe]) return;
      seen[safe] = 1;
      attrs.push(safe + '="' + escapeAttr(truncateText(normalizeText(value), 200)) + '"');
    }
    for (var i = 0; i < ATTR_NAMES.length; i++) {
      var name = ATTR_NAMES[i];
      var value = el.getAttribute(name);
      if (value === null) continue;
      if (name === "type" && tag !== "input" && tag !== "button") continue;
      if (name === "contenteditable" && value === "false") continue;
      push(name, value || ((name === "disabled" || name === "readonly" || name === "required" || name === "multiple" || name === "open") ? name : ""));
    }
    if (tag === "input") {
      var type = String(el.type || "").toLowerCase();
      if (type === "checkbox" || type === "radio") { if (el.checked) push("checked", "checked"); }
      else if (includeValue && type !== "file" && type !== "password" && type !== "hidden" && el.value) push("value", el.value);
    }
    if (tag === "button" && includeValue && el.value) push("value", el.value);
    if (INTERACTIVE_TAGS[tag.toUpperCase()] || el.hasAttribute("role") || el.hasAttribute("contenteditable") || el.hasAttribute("id")) {
      var cls = normalizeText(el.getAttribute("class") || "");
      if (cls) push("class", truncateText(cls, 100));
    }
    return attrs.join(" ");
  }

  function serializeSelect(el, tag) {
    var attrs = buildAttrs(el, tag);
    var opts = [];
    for (var i = 0; i < Math.min(el.options.length, 40); i++) {
      var o = el.options[i];
      var val = o.value ? ' value="' + escapeAttr(truncateText(normalizeText(o.value), 80)) + '"' : "";
      opts.push("<option" + val + (o.selected ? " selected" : "") + ">" + escapeHtml(truncateText(normalizeText(o.textContent || ""), 80)) + "</option>");
    }
    return "<select" + (attrs ? " " + attrs : "") + ">" + opts.join("") + "</select>";
  }

  function captureDomSnapshot(opts) {
    if (!d.body) return null;
    var vw = w.innerWidth || d.documentElement.clientWidth || 0;
    var vh = w.innerHeight || d.documentElement.clientHeight || 0;
    var maxHtml = Math.max(4000, Math.min(20000, (opts && opts.maxHtmlChars) || 8000));
    var maxText = Math.max(1000, Math.min(12000, (opts && opts.maxTextChars) || 3000));
    var visibleOnly = !(opts && opts.visibleOnly === false);
    var parts = [], used = 0, stopped = false, truncated = false, visited = 0;
    function append(html) {
      if (!html) return true;
      if (used + html.length > maxHtml) { stopped = true; truncated = true; return false; }
      parts.push(html); used += html.length; return true;
    }
    function directText(el) {
      var out = "";
      for (var i = 0; i < el.childNodes.length; i++) {
        var n = el.childNodes[i];
        if (n.nodeType !== 3) continue;
        var clean = normalizeText(n.nodeValue || "");
        if (!clean) continue;
        try {
          var range = d.createRange();
          range.selectNodeContents(n);
          var rects = range.getClientRects();
          var hit = false;
          for (var j = 0; j < rects.length; j++) if (intersects(rects[j], vw, vh)) { hit = true; break; }
          if (!hit) continue;
        } catch (e) {}
        out = out ? out + " " + clean : clean;
      }
      return truncateText(out, 700);
    }
    function walk(el, depth) {
      if (stopped) return "";
      if (depth > 22) { truncated = true; return ""; }
      visited++;
      if (visited > 4000) { stopped = true; truncated = true; return ""; }
      if (isExcludedEl(el) || isSensitiveInput(el) || styleHidden(el)) return "";
      var tag = el.tagName ? el.tagName.toLowerCase() : "";
      var rect = el.getBoundingClientRect();
      var display = "";
      try { display = w.getComputedStyle(el).display; } catch (e) {}
      if (!(rect.width > 0 && rect.height > 0 && intersects(rect, vw, vh)) && display !== "contents") return "";
      if (tag === "select") return serializeSelect(el, tag);
      if (tag === "textarea") {
        var tattrs = buildAttrs(el, tag, false);
        return "<textarea" + (tattrs ? " " + tattrs : "") + ">" + escapeHtml(truncateText(normalizeText(el.value), 600)) + "</textarea>";
      }
      if (tag === "input") {
        var iattrs = buildAttrs(el, tag);
        return "<input" + (iattrs ? " " + iattrs : "") + ">";
      }
      if (tag === "br") return "<br>";
      if (tag === "option" || tag === "optgroup") return "";
      var children = [];
      for (var i = 0; i < el.children.length; i++) {
        var childHtml = walk(el.children[i], depth + 1);
        if (childHtml) children.push(childHtml);
        if (stopped) break;
      }
      var text = directText(el);
      var inner = [text].concat(children).filter(Boolean).join(" ").trim();
      if (!inner) return "";
      var attrs = buildAttrs(el, tag);
      var special = STRUCTURAL_TAGS[el.tagName] || INTERACTIVE_TAGS[el.tagName] || !!attrs;
      if (!special) return inner;
      return "<" + tag + (attrs ? " " + attrs : "") + ">" + inner + "</" + tag + ">";
    }
    for (var i = 0; i < d.body.children.length; i++) {
      var html = walk(d.body.children[i], 0);
      if (html && !append(html)) break;
      if (stopped) break;
    }
    // Controls and scrollables. In strict visible-only mode anything outside
    // the current viewport is never captured or sent.
    var controls = [];
    var ctrls = d.querySelectorAll(CONTROL_SELECTOR);
    for (var ci = 0; ci < ctrls.length && controls.length < 30; ci++) {
      var c = ctrls[ci];
      if (isExcludedEl(c) || isSensitiveInput(c) || styleHidden(c)) continue;
      var cr = c.getBoundingClientRect();
      if (cr.width <= 0 || cr.height <= 0) continue;
      if (visibleOnly && !intersects(cr, vw, vh)) continue;
      var ctag = c.tagName.toLowerCase();
      if (ctag === "input") {
        var ctype = String(c.type || "").toLowerCase();
        if (SENSITIVE_TYPES[ctype]) continue;
        var cattrs = buildAttrs(c, ctag);
        if (ctype === "checkbox" || ctype === "radio") {
          var clabel = c.getAttribute("aria-label") || (c.labels && c.labels[0] && c.labels[0].textContent) || c.value || "";
          controls.push("<input" + (cattrs ? " " + cattrs : "") + ">" + (clabel ? " " + escapeHtml(truncateText(normalizeText(clabel), 100)) : ""));
        } else controls.push("<input" + (cattrs ? " " + cattrs : "") + ">");
      } else if (ctag === "select") {
        controls.push(serializeSelect(c, ctag));
      } else if (ctag === "textarea") {
        var tcattrs = buildAttrs(c, ctag, false);
        controls.push("<textarea" + (tcattrs ? " " + tcattrs : "") + ">" + escapeHtml(truncateText(normalizeText(c.value), 160)) + "</textarea>");
      } else {
        var cattrs2 = buildAttrs(c, ctag, false);
        var ctext = normalizeText(c.innerText || c.textContent || "");
        var off = (!visibleOnly && !intersects(cr, vw, vh)) ? " [offscreen]" : "";
        controls.push("<" + ctag + (cattrs2 ? " " + cattrs2 : "") + ">" + escapeHtml(truncateText(ctext, 140)) + "</" + ctag + ">" + off);
      }
    }
    var scrollables = [];
    var all = d.body.querySelectorAll("*");
    for (var si = 0; si < all.length && scrollables.length < 5; si++) {
      var s = all[si];
      if (isExcludedEl(s) || styleHidden(s)) continue;
      var stag = s.tagName.toLowerCase();
      if (stag === "input" || stag === "textarea" || stag === "select" || stag === "option" || stag === "html" || stag === "body") continue;
      var sr = s.getBoundingClientRect();
      if (sr.width <= 0 || sr.height <= 0) continue;
      if (visibleOnly && !intersects(sr, vw, vh)) continue;
      var scs = w.getComputedStyle(s);
      var sy = s.scrollHeight > s.clientHeight + 4 && /(auto|scroll|overlay)/.test(scs.overflowY);
      var sx = s.scrollWidth > s.clientWidth + 4 && /(auto|scroll|overlay)/.test(scs.overflowX);
      if (!sy && !sx) continue;
      var sattrs = buildAttrs(s, stag, false);
      var stext = truncateText(normalizeText(String(s.innerText || s.textContent || "").slice(0, 120)), 80);
      scrollables.push("<" + stag + (sattrs ? " " + sattrs : "") + "> scrollTop=" + Math.round(s.scrollTop) + " maxTop=" + Math.max(0, Math.round(s.scrollHeight - s.clientHeight)) + " scrollLeft=" + Math.round(s.scrollLeft) + " maxLeft=" + Math.max(0, Math.round(s.scrollWidth - s.clientWidth)) + " clientHeight=" + Math.round(s.clientHeight) + (stext ? ' text="' + escapeAttr(stext) + '"' : ""));
    }
    var textCtx = captureVisibleContext(maxText);
    var href = "";
    try { href = w.location.href.slice(0, 500); } catch (e) {}
    return {
      title: (d.title || "").slice(0, 200),
      url: href,
      viewport: { width: vw, height: vh, scrollX: Math.round(w.scrollX || 0), scrollY: Math.round(w.scrollY || 0), pageHeight: Math.round(Math.max(d.documentElement.scrollHeight, d.body.scrollHeight)) },
      visibleHtml: parts.join(" ").trim().slice(0, maxHtml),
      controls: controls,
      scrollables: scrollables,
      text: textCtx ? textCtx.text : "",
      truncated: truncated || !!(textCtx && textCtx.text.length >= maxText)
    };
  }

  // ── Declarative page-action executor (no eval / no network) ──────────────
  function isSafeSelector(s) { return typeof s === "string" && s.trim().length > 0 && SAFE_SELECTOR.test(s.trim()); }
  function resolveAll(selector) {
    var list = [];
    try { list = Array.prototype.slice.call(d.querySelectorAll(selector)); } catch (e) { throw new Error("انتخابگر CSS نامعتبر است."); }
    return list.filter(function (n) {
      if (!n || !n.isConnected || isExcludedEl(n) || isSensitiveInput(n) || styleHidden(n)) return false;
      var r = n.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }
  function elementText(n) {
    if (!n) return "";
    if (n.tagName === "INPUT") return isSensitiveInput(n) ? "" : normalizeText(n.value || n.getAttribute("aria-label") || n.getAttribute("placeholder") || n.getAttribute("title") || "");
    if (n.tagName === "TEXTAREA") return normalizeText(n.value || n.getAttribute("aria-label") || n.getAttribute("placeholder") || "");
    if (n.tagName === "SELECT") return normalizeText(n.options[n.selectedIndex] ? n.options[n.selectedIndex].textContent : n.value);
    return normalizeText(n.innerText || n.textContent || "");
  }
  function resolveOne(selector, text) {
    if (!isSafeSelector(selector)) throw new Error("انتخابگر CSS نامعتبر است.");
    var all = resolveAll(String(selector).trim());
    if (text) {
      var needle = normalizeText(text).toLowerCase();
      for (var i = 0; i < all.length; i++) {
        var n = all[i];
        var hay = [elementText(n), n.getAttribute("aria-label") || "", n.getAttribute("title") || "", n.getAttribute("placeholder") || "", n.getAttribute("name") || ""];
        for (var j = 0; j < hay.length; j++) if (normalizeText(hay[j]).toLowerCase().indexOf(needle) !== -1) return n;
      }
      throw new Error("المانی با متن «" + text + "» پیدا نشد.");
    }
    if (!all.length) throw new Error("المانی برای انتخابگر «" + selector + "» پیدا نشد.");
    return all[0];
  }
  function nativeSetValue(el, value) {
    var proto = el.tagName === "TEXTAREA" ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) desc.set.call(el, value); else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function sanitizeHtml(html) {
    var tpl = d.createElement("template");
    tpl.innerHTML = String(html || "");
    function clean(node) {
      var kids = Array.prototype.slice.call(node.childNodes);
      for (var i = 0; i < kids.length; i++) {
        var child = kids[i];
        if (child.nodeType === 8) { if (child.parentNode) child.parentNode.removeChild(child); continue; }
        if (child.nodeType !== 1) continue;
        if (DANGEROUS_TAGS[child.tagName.toUpperCase()]) { if (child.parentNode) child.parentNode.removeChild(child); continue; }
        var attrs = Array.prototype.slice.call(child.attributes || []);
        for (var a = 0; a < attrs.length; a++) {
          var name = attrs[a].name.toLowerCase(), value = attrs[a].value || "";
          if (name.indexOf("on") === 0 || name === "srcdoc" || name === "srcset" || name === "src" || name === "xlink:href" || name === "formaction" || name === "action") { child.removeAttribute(attrs[a].name); continue; }
          if (name === "href" && UNSAFE_URL.test(value)) { child.removeAttribute(attrs[a].name); continue; }
          if (name === "style" && UNSAFE_CSS.test(value)) { child.removeAttribute(attrs[a].name); continue; }
        }
        clean(child);
      }
    }
    clean(tpl.content);
    return tpl.innerHTML;
  }
  function validatePlan(plan, policy) {
    if (!policy || policy.actionsEnabled !== true) return "اقدامات صفحه غیرفعال است.";
    if (!plan || typeof plan !== "object" || !Array.isArray(plan.steps)) return "ساختار اقدام نامعتبر است.";
    var maxSteps = Math.max(1, Math.min(30, Number(policy.maxStepsPerAction) || 12));
    function validateSteps(list) {
      if (!Array.isArray(list) || !list.length || list.length > maxSteps) return "تعداد گام‌های اقدام نامعتبر است.";
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!s || typeof s !== "object" || typeof s.op !== "string" || !ALLOWED_OPS[s.op]) return "عملیات اقدام مجاز نیست.";
        if (HTML_OPS[s.op] && policy.allowHtmlEdits !== true) return "ویرایش HTML/CSS/DOM غیرفعال است.";
        if (s.op === "sleep") { if (typeof s.ms !== "number" || !isFinite(s.ms)) return "مقدار sleep نامعتبر است."; continue; }
        if (s.op === "scroll" && !s.selector) continue;
        if (!isSafeSelector(s.selector)) return "selector نامعتبر است.";
        if (s.op === "htmlSet" || s.op === "htmlAppend" || s.op === "create") {
          if (typeof s.html !== "string" || !s.html.trim() || s.html.length > 8000 || UNSAFE_HTML.test(s.html)) return "محتوای HTML ایمن نیست.";
        }
        if (s.op === "styleSet") {
          if (!STYLE_PROPS[String(s.property || "").toLowerCase()] || typeof s.value !== "string" || UNSAFE_CSS.test(s.value)) return "استایل نامعتبر است.";
        }
        if (s.op === "attrSet") {
          if (!SAFE_ATTR_NAME.test(String(s.name || "")) || UNSAFE_HTML.test(String(s.value || ""))) return "ویژگی نامعتبر است.";
        }
      }
      return null;
    }
    var mainErr = validateSteps(plan.steps);
    if (mainErr) return mainErr;
    if (plan.undoSteps !== undefined && plan.undoSteps !== null) {
      if (!Array.isArray(plan.undoSteps)) return "ساختار undoSteps نامعتبر است.";
      if (plan.undoSteps.length) {
        var undoErr = validateSteps(plan.undoSteps);
        if (undoErr) return undoErr;
      }
    }
    return null;
  }

  function captureBefore() {
    var controls = [];
    var nodes = d.querySelectorAll("input, textarea, select, [contenteditable='true']");
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.closest && n.closest("[data-assistant-ignore],[data-botler-widget]")) continue;
      if (n.tagName === "INPUT") {
        var t = String(n.type || "").toLowerCase();
        if (SENSITIVE_TYPES[t] || t === "submit" || t === "button" || t === "reset" || t === "image") continue;
        if (t === "checkbox" || t === "radio") controls.push({ el: n, kind: t, value: n.checked });
        else controls.push({ el: n, kind: "text", value: n.value });
      } else if (n.tagName === "TEXTAREA") controls.push({ el: n, kind: "text", value: n.value });
      else if (n.tagName === "SELECT") controls.push({ el: n, kind: "select", value: n.value, index: n.selectedIndex });
      else if (n.isContentEditable) controls.push({ el: n, kind: "contenteditable", value: n.textContent || "" });
    }
    var scrollables = [];
    var all = d.querySelectorAll("*");
    for (var a = 0; a < all.length && scrollables.length < 250; a++) {
      var e = all[a];
      if (e === d.body || e === d.documentElement) continue;
      if (e.closest && e.closest("[data-assistant-ignore],[data-botler-widget]")) continue;
      if (e.scrollHeight > e.clientHeight + 4 || e.scrollWidth > e.clientWidth + 4 || e.scrollTop !== 0 || e.scrollLeft !== 0) scrollables.push({ el: e, top: e.scrollTop, left: e.scrollLeft });
    }
    var tab = d.querySelector('[role="tab"][aria-selected="true"]:not([data-assistant-ignore])');
    return { wx: w.scrollX, wy: w.scrollY, tab: tab, scrollables: scrollables, controls: controls };
  }
  function restoreBefore(st) {
    if (st.tab && st.tab.isConnected && st.tab.getAttribute("aria-selected") !== "true") { try { st.tab.click(); } catch (e) {} }
    try { w.scrollTo(st.wx, st.wy); } catch (e) {}
    for (var i = 0; i < st.scrollables.length; i++) {
      var sc = st.scrollables[i];
      if (!sc.el.isConnected) continue;
      sc.el.scrollTop = sc.top; sc.el.scrollLeft = sc.left;
    }
    for (var j = 0; j < st.controls.length; j++) {
      var c = st.controls[j], elc = c.el;
      if (!elc.isConnected) continue;
      try {
        if (c.kind === "checkbox" || c.kind === "radio") {
          if (elc.checked !== c.value && !elc.disabled) {
            elc.checked = c.value;
            elc.dispatchEvent(new Event("input", { bubbles: true }));
            elc.dispatchEvent(new Event("change", { bubbles: true }));
          }
        } else if (c.kind === "select") {
          elc.value = c.value; elc.selectedIndex = c.index;
          elc.dispatchEvent(new Event("input", { bubbles: true }));
          elc.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (c.kind === "contenteditable") {
          if ((elc.textContent || "") !== c.value) { elc.textContent = c.value; elc.dispatchEvent(new Event("input", { bubbles: true })); }
        } else if (elc.value !== c.value) nativeSetValue(elc, c.value);
      } catch (e) {}
    }
  }
  function settle() {
    return new Promise(function (resolve) {
      if (typeof w.requestAnimationFrame === "function") {
        w.requestAnimationFrame(function () { w.requestAnimationFrame(function () { resolve(); }); });
      } else setTimeout(resolve, 40);
    });
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, Math.max(0, Math.min(3000, Number(ms) || 0))); }); }
  function waitForSelector(selector, timeoutMs) {
    var started = Date.now(), timeout = Math.max(100, Math.min(8000, Number(timeoutMs) || 3000));
    return new Promise(function (resolve, reject) {
      (function poll() {
        var hit = resolveAll(selector)[0];
        if (hit) return resolve(hit);
        if (Date.now() - started >= timeout) return reject(new Error("مهلت انتظار برای «" + selector + "» تمام شد."));
        setTimeout(poll, 80);
      })();
    });
  }

  function applyStep(step, undoOps, outputs) {
    var target;
    if (step.op === "scroll") {
      if (step.selector) {
        target = resolveOne(step.selector);
        if (step.to === "top") target.scrollTo({ top: 0, behavior: "auto" });
        else if (step.to === "bottom") target.scrollTo({ top: target.scrollHeight, behavior: "auto" });
        else target.scrollBy({ left: Number(step.dx) || 0, top: Number(step.dy) || 0, behavior: "auto" });
      } else {
        if (step.to === "top") w.scrollTo({ top: 0, left: w.scrollX, behavior: "auto" });
        else if (step.to === "bottom") w.scrollTo({ top: d.documentElement.scrollHeight, behavior: "auto" });
        else w.scrollBy({ left: Number(step.dx) || 0, top: Number(step.dy) || 0, behavior: "auto" });
      }
      return Promise.resolve();
    }
    if (step.op === "click") {
      target = resolveOne(step.selector, step.text);
      if (target.disabled || target.getAttribute("aria-disabled") === "true") throw new Error("المان غیرفعال است.");
      if (target.focus) { try { target.focus({ preventScroll: true }); } catch (e) {} }
      target.click();
      return Promise.resolve();
    }
    if (step.op === "fill") {
      target = resolveOne(step.selector);
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
        var type = String(target.type || "text").toLowerCase();
        if (target.disabled || target.readOnly) throw new Error("فیلد غیرفعال یا فقط‌خواندنی است.");
        if (type === "checkbox" || type === "radio" || type === "file" || type === "password" || type === "hidden") throw new Error("این نوع فیلد قابل پر کردن نیست.");
        var prev = target.value;
        nativeSetValue(target, step.append ? prev + String(step.value) : String(step.value));
        undoOps.push(function () { if (target.isConnected) nativeSetValue(target, prev); });
      } else if (target.isContentEditable) {
        var prevText = target.textContent || "";
        target.textContent = step.append ? prevText + String(step.value) : String(step.value);
        target.dispatchEvent(new Event("input", { bubbles: true }));
        undoOps.push(function () { target.textContent = prevText; target.dispatchEvent(new Event("input", { bubbles: true })); });
      } else throw new Error("فیلد قابل پر کردن پیدا نشد.");
      return Promise.resolve();
    }
    if (step.op === "select") {
      target = resolveOne(step.selector);
      if (target.tagName !== "SELECT") throw new Error("المان select نیست.");
      if (target.disabled) throw new Error("لیست انتخاب غیرفعال است.");
      var needle = normalizeText(step.value).toLowerCase(), opt = null;
      for (var i = 0; i < target.options.length && !opt; i++) if (target.options[i].value === step.value) opt = target.options[i];
      for (var j = 0; j < target.options.length && !opt; j++) if (normalizeText(target.options[j].textContent || "").toLowerCase() === needle) opt = target.options[j];
      for (var k = 0; k < target.options.length && !opt; k++) if (normalizeText(target.options[k].textContent || "").toLowerCase().indexOf(needle) !== -1) opt = target.options[k];
      if (!opt) throw new Error("گزینه «" + step.value + "» پیدا نشد.");
      var pv = target.value, pi = target.selectedIndex;
      target.value = opt.value; opt.selected = true;
      target.dispatchEvent(new Event("input", { bubbles: true }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
      undoOps.push(function () { if (!target.isConnected) return; target.value = pv; target.selectedIndex = pi; target.dispatchEvent(new Event("input", { bubbles: true })); target.dispatchEvent(new Event("change", { bubbles: true })); });
      return Promise.resolve();
    }
    if (step.op === "check") {
      target = resolveOne(step.selector);
      if (target.tagName !== "INPUT" || (target.type !== "checkbox" && target.type !== "radio")) throw new Error("چک‌باکس یا رادیو پیدا نشد.");
      if (target.disabled) throw new Error("ورودی غیرفعال است.");
      var pc = target.checked;
      if (target.checked !== !!step.checked) {
        if (target.type === "radio" && !step.checked) throw new Error("رادیو را نمی‌توان مستقیماً غیرفعال کرد.");
        target.click();
        if (target.checked !== !!step.checked) { target.checked = !!step.checked; target.dispatchEvent(new Event("input", { bubbles: true })); target.dispatchEvent(new Event("change", { bubbles: true })); }
      }
      undoOps.push(function () { if (!target.isConnected || target.disabled || target.checked === pc) return; target.checked = pc; target.dispatchEvent(new Event("input", { bubbles: true })); target.dispatchEvent(new Event("change", { bubbles: true })); });
      return Promise.resolve();
    }
    if (step.op === "focus") {
      target = resolveOne(step.selector);
      if (target.focus) target.focus({ preventScroll: true });
      return Promise.resolve();
    }
    if (step.op === "waitFor") return waitForSelector(step.selector, step.timeoutMs);
    if (step.op === "sleep") return sleep(step.ms);
    if (step.op === "read") {
      target = resolveOne(step.selector);
      outputs.push(((step.label ? step.label + ": " : "") + truncateText(elementText(target), 400)).slice(0, 500));
      return Promise.resolve();
    }
    if (!state.policy || state.policy.allowHtmlEdits !== true) throw new Error("ویرایش HTML/CSS/DOM غیرفعال است.");
    if (step.op === "htmlSet") {
      target = resolveOne(step.selector);
      var prevHtml = target.innerHTML;
      target.innerHTML = sanitizeHtml(step.html);
      undoOps.push(function () { if (target.isConnected) target.innerHTML = prevHtml; });
      return Promise.resolve();
    }
    if (step.op === "htmlAppend" || step.op === "create") {
      target = resolveOne(step.selector);
      var tpl = d.createElement("template");
      tpl.innerHTML = sanitizeHtml(step.html);
      var added = Array.prototype.slice.call(tpl.content.childNodes);
      var pos = step.op === "htmlAppend" ? "append" : (step.position || "append");
      if (pos === "prepend") target.insertBefore(tpl.content, target.firstChild);
      else if (pos === "before" && target.parentNode) target.parentNode.insertBefore(tpl.content, target);
      else if (pos === "after" && target.parentNode) target.parentNode.insertBefore(tpl.content, target.nextSibling);
      else target.appendChild(tpl.content);
      undoOps.push(function () { for (var i = 0; i < added.length; i++) if (added[i].parentNode) added[i].parentNode.removeChild(added[i]); });
      return Promise.resolve();
    }
    if (step.op === "textSet") {
      target = resolveOne(step.selector);
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
        var pv2 = target.value;
        nativeSetValue(target, String(step.text));
        undoOps.push(function () { if (target.isConnected) nativeSetValue(target, pv2); });
      } else {
        var ph = target.innerHTML;
        target.textContent = String(step.text);
        undoOps.push(function () { if (target.isConnected) target.innerHTML = ph; });
      }
      return Promise.resolve();
    }
    if (step.op === "styleSet") {
      target = resolveOne(step.selector);
      if (!target.style) throw new Error("المان استایل‌پذیر نیست.");
      var prop = String(step.property).toLowerCase();
      var oldVal = target.style.getPropertyValue(prop), oldPrio = target.style.getPropertyPriority(prop);
      target.style.setProperty(prop, step.value);
      undoOps.push(function () { if (oldVal) target.style.setProperty(prop, oldVal, oldPrio); else target.style.removeProperty(prop); });
      return Promise.resolve();
    }
    if (step.op === "attrSet") {
      target = resolveOne(step.selector);
      var had = target.hasAttribute(step.name), oldAttr = had ? target.getAttribute(step.name) : "";
      target.setAttribute(step.name, step.value);
      undoOps.push(function () { if (had) target.setAttribute(step.name, oldAttr); else target.removeAttribute(step.name); });
      return Promise.resolve();
    }
    if (step.op === "classAdd" || step.op === "classRemove") {
      target = resolveOne(step.selector);
      var classes = String(step.value || "").split(/\s+/).filter(Boolean), changed = [];
      for (var ci = 0; ci < classes.length; ci++) {
        var has = target.classList.contains(classes[ci]);
        if (step.op === "classAdd" && !has) { target.classList.add(classes[ci]); changed.push(classes[ci]); }
        if (step.op === "classRemove" && has) { target.classList.remove(classes[ci]); changed.push(classes[ci]); }
      }
      undoOps.push(function () { for (var ci = 0; ci < changed.length; ci++) { if (step.op === "classAdd") target.classList.remove(changed[ci]); else target.classList.add(changed[ci]); } });
      return Promise.resolve();
    }
    if (step.op === "remove") {
      target = resolveOne(step.selector);
      var parent = target.parentNode, next = target.nextSibling;
      if (!parent) throw new Error("المان والد پیدا نشد.");
      parent.removeChild(target);
      undoOps.push(function () { if (!target.isConnected && parent.isConnected) parent.insertBefore(target, next); });
      return Promise.resolve();
    }
    throw new Error("عملیات مجاز نیست.");
  }

  function executePlan(plan) {
    var policy = state.policy;
    var err = validatePlan(plan, policy);
    if (err) return Promise.resolve({ ok: false, summary: (plan && plan.summary) || "اقدام", error: err });
    var before = captureBefore();
    var undoOps = [], outputs = [], timedOut = false, timer = null;
    var timeoutMs = Math.max(1000, Math.min(30000, Number(policy.timeoutMs) || 6000));
    function rollback() {
      for (var i = undoOps.length - 1; i >= 0; i--) { try { undoOps[i](); } catch (e) {} }
      restoreBefore(before);
    }
    var chain = Promise.resolve();
    plan.steps.forEach(function (step, idx) {
      chain = chain.then(function () {
        if (timedOut) throw new Error("مهلت اجرای اقدام تمام شد.");
        return Promise.resolve().then(function () { return applyStep(step, undoOps, outputs); }).then(function () { return settle(); }).catch(function (e) {
          var msg = e && e.message ? e.message : "خطای نامشخص";
          throw new Error("گام " + (idx + 1) + " (" + step.op + "): " + msg);
        });
      });
    });
    var timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () { timedOut = true; reject(new Error("مهلت اجرای اقدام تمام شد.")); }, timeoutMs);
    });
    return Promise.race([chain, timeout]).then(function () {
      clearTimeout(timer);
      var undoId = "undo-" + (++state.undoSeq);
      state.undos.push({
        id: undoId,
        run: function () {
          var undoSteps = Array.isArray(plan.undoSteps) ? plan.undoSteps : [];
          return undoSteps.reduce(function (chain, step) {
            return chain.then(function () {
              return Promise.resolve().then(function () { return applyStep(step, [], []); }).catch(function () {});
            });
          }, Promise.resolve()).then(function () { rollback(); return settle(); });
        }
      });
      while (state.undos.length > 5) state.undos.shift();
      return { ok: true, summary: plan.summary || "اقدام انجام شد.", output: outputs.join(" | ").slice(0, 500), hasUndo: true, undoId: undoId };
    }).catch(function (e) {
      clearTimeout(timer);
      rollback();
      return { ok: false, summary: plan.summary || "اقدام", error: e && e.message ? e.message : "اقدام ناموفق بود." };
    });
  }

  // ── HUD (visible near the launcher while the panel is closed) ────────────
  function renderHud() {
    if (!state.hud) return;
    var hud = state.hud;
    while (hud.firstChild) hud.removeChild(hud.firstChild);
    if (state.open) return;
    var st = state.assistantState;
    if (!st) return;
    var phase = st.phase || "idle";
    if (phase !== "idle") {
      var row = el("div", "hud-row");
      var dot = el("span", "dot" + (phase === "recording" ? " rec" : ""));
      var box = el("div");
      var titleText = phase === "recording" ? "در حال شنیدن…" : phase === "transcribing" ? "در حال تبدیل صدا به متن…" : phase === "thinking" ? "در حال انجام…" : phase === "speaking" ? "در حال خواندن پاسخ…" : "";
      if (titleText) {
        var title = el("p", "hud-title");
        title.appendChild(dot);
        var titleLabel = d.createElement("span");
        titleLabel.textContent = titleText;
        title.appendChild(titleLabel);
        box.appendChild(title);
      }
      var hintText = phase === "recording" ? "برای ارسال رها کنید · برای لغو دور شوید" : phase === "speaking" ? "برای توقف روی دکمه بزنید" : "";
      if (hintText) box.appendChild(el("p", "hud-hint", hintText));
      if (st.transcript) box.appendChild(el("p", "hud-transcript", st.transcript));
      row.appendChild(box);
      hud.appendChild(row);
    }
    if (st.confirmation && st.confirmation.message) {
      var card = el("div", "hud-card warn");
      card.appendChild(el("p", "hud-title", "تأیید لازم است"));
      card.appendChild(el("p", "hud-hint", st.confirmation.message));
      var actions = el("div", "hud-actions");
      var run = el("button", "hud-btn primary", "اجرا");
      run.type = "button";
      run.addEventListener("click", function () { sendToIframe({ type: "assistant:confirm-action" }); });
      var cancel = el("button", "hud-btn", "انصراف");
      cancel.type = "button";
      cancel.addEventListener("click", function () { sendToIframe({ type: "assistant:cancel-action" }); });
      actions.appendChild(run); actions.appendChild(cancel);
      card.appendChild(actions);
      hud.appendChild(card);
    }
    if (st.notice && st.notice.message) {
      var tone = st.notice.tone || "info";
      var ncard = el("div", "hud-card " + (tone === "error" ? "err" : tone === "action" ? "ok" : ""));
      var nrow = el("div", "hud-row");
      var nbox = el("div");
      nbox.appendChild(el("p", "", st.notice.message));
      nrow.appendChild(nbox);
      var close = el("button", "hud-close", "×");
      close.type = "button";
      close.setAttribute("aria-label", "بستن پیام");
      close.addEventListener("click", function () { sendToIframe({ type: "assistant:dismiss-notice" }); });
      nrow.appendChild(close);
      ncard.appendChild(nrow);
      if (st.notice.canUndo) {
        var na = el("div", "hud-actions");
        var undoBtn = el("button", "hud-btn", "برگرداندن");
        undoBtn.type = "button";
        undoBtn.addEventListener("click", function () { sendToIframe({ type: "assistant:undo" }); });
        na.appendChild(undoBtn);
        ncard.appendChild(na);
      }
      hud.appendChild(ncard);
    }
  }

  function updateLauncherVisual() {
    if (!state.launcher) return;
    var phase = state.assistantState ? state.assistantState.phase : "idle";
    state.launcher.classList.toggle("recording", phase === "recording");
    state.launcher.classList.toggle("speaking", phase === "speaking");
    if (state.avatar) state.avatar.setPhase(phase || "idle");
    var idleLabel = isMascotStyle() ? launcherLabel() : defaultBubbleText() + (state.voiceAllowed === false ? "" : " — نگه دارید و صحبت کنید");
    var label = phase === "speaking" ? "توقف خواندن پاسخ" : phase === "recording" ? "در حال شنیدن" : idleLabel;
    state.launcher.setAttribute("aria-label", label);
  }

  function sendToIframe(payload) {
    try {
      if (state.iframe && state.iframe.contentWindow) state.iframe.contentWindow.postMessage(payload, baseOrigin());
    } catch (e) {}
  }

  // Bridge page-context + page-assistant requests from the widget iframe.
  function onWidgetMessage(ev) {
    if (state.destroyed) return;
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
        try { context = captureVisibleContext(6000); } catch (e) { context = null; }
      }
      sendToIframe({ type: "ai-receptionist:page-context", requestId: requestId, context: context });
      return;
    }
    if (type === "assistant:widget-ready") {
      state.widgetReady = true;
      markPanelReady();
      if (state.pendingPtt) flushPendingPtt();
      return;
    }
    if (type === "assistant:policy") {
      var p = ev.data.policy;
      if (p && typeof p === "object") {
        state.policy = {
          actionsEnabled: p.actionsEnabled === true,
          allowHtmlEdits: p.allowHtmlEdits === true,
          voiceInputEnabled: p.voiceInputEnabled === true,
          voiceReadAloudEnabled: p.voiceReadAloudEnabled === true,
          visibleOnly: p.visibleOnly !== false,
          maxActionsPerTurn: Math.max(1, Math.min(10, Number(p.maxActionsPerTurn) || 4)),
          maxStepsPerAction: Math.max(1, Math.min(30, Number(p.maxStepsPerAction) || 12)),
          timeoutMs: Math.max(1000, Math.min(30000, Number(p.timeoutMs) || 6000)),
          maxSnapshotChars: Math.max(4000, Math.min(20000, Number(p.maxSnapshotChars) || 8000)),
          maxTextChars: Math.max(1000, Math.min(12000, Number(p.maxTextChars) || 3000))
        };
        state.voiceAllowed = state.policy.voiceInputEnabled;
        if (state.pendingPtt === "start" && state.policy.voiceInputEnabled === false) {
          state.pendingPtt = null;
          if (state.pendingPttTimer) { clearTimeout(state.pendingPttTimer); state.pendingPttTimer = null; }
          localNotice("گفتار صوتی برای این ویجت فعال نیست.", "error");
          if (state.avatar) { state.avatar.setPhase("idle"); state.avatar.setMood("curious", 1800); }
        }
        updateLauncherVisual();
      }
      return;
    }
    if (type === "assistant:state") {
      var st = ev.data.state;
      state.assistantState = st && typeof st === "object" ? st : null;
      updateLauncherVisual();
      renderHud();
      return;
    }
    if (type === "assistant:avatar-cue") {
      applyAvatarCue(ev.data.cue);
      return;
    }
    if (type === "assistant:snapshot-request") {
      var sid = typeof ev.data.requestId === "string" ? ev.data.requestId : "";
      var snapshot = null;
      if (state.policy && state.policy.actionsEnabled === true) {
        try {
          snapshot = captureDomSnapshot({ maxHtmlChars: state.policy.maxSnapshotChars, maxTextChars: state.policy.maxTextChars, visibleOnly: state.policy.visibleOnly !== false });
        } catch (e) { snapshot = null; }
      }
      sendToIframe({ type: "assistant:snapshot", requestId: sid, snapshot: snapshot });
      return;
    }
    if (type === "assistant:action-execute") {
      var aid = typeof ev.data.requestId === "string" ? ev.data.requestId : "";
      var plan = ev.data.plan;
      if (state.activeAction) {
        sendToIframe({ type: "assistant:action-result", requestId: aid, ok: false, summary: (plan && plan.summary) || "اقدام", error: "یک اقدام دیگر در حال اجراست." });
        return;
      }
      state.activeAction = true;
      executePlan(plan).then(function (result) {
        state.activeAction = false;
        result.requestId = aid;
        sendToIframe(Object.assign({ type: "assistant:action-result" }, result));
      }).catch(function (e) {
        state.activeAction = false;
        sendToIframe({ type: "assistant:action-result", requestId: aid, ok: false, summary: (plan && plan.summary) || "اقدام", error: e && e.message ? e.message : "اقدام ناموفق بود." });
      });
      return;
    }
    if (type === "assistant:action-undo") {
      var uid = typeof ev.data.requestId === "string" ? ev.data.requestId : "";
      var undoId = typeof ev.data.undoId === "string" ? ev.data.undoId : "";
      var idx = -1;
      for (var ui = 0; ui < state.undos.length; ui++) if (state.undos[ui].id === undoId) idx = ui;
      if (idx === -1) {
        sendToIframe({ type: "assistant:undo-result", requestId: uid, ok: false, error: "اقدام قابل بازگردانی پیدا نشد." });
        return;
      }
      var entry = state.undos[idx];
      Promise.resolve().then(function () { return entry.run(); }).then(function () {
        sendToIframe({ type: "assistant:undo-result", requestId: uid, ok: true });
      }).catch(function (e) {
        sendToIframe({ type: "assistant:undo-result", requestId: uid, ok: false, error: e && e.message ? e.message : "بازگردانی ناموفق بود." });
      });
      return;
    }
  }
  addWindowEventListener("message", onWidgetMessage);

  function applyConfig(opts) {
    if (state.destroyed) return;
    if (!opts || typeof opts !== "object") return;
    if (opts.__open) { if (state.loaded) setOpen(true); else state.pendingOpen = true; return; }
    if (opts.__close) { state.pendingOpen = false; if (state.loaded) setOpen(false); return; }
    if (opts.tenantId) state.tenantId = String(opts.tenantId);
    if (opts.accentColor) state.accentColor = safeColor(opts.accentColor);
    if (opts.position === "left" || opts.position === "right") { state.position = opts.position; state.positionExplicit = true; state.positionFromInit = true; }
    if (LAUNCHER_STYLES[opts.launcherStyle]) state.launcherStyle = opts.launcherStyle;
    if (opts.launcherSize !== undefined) state.launcherSize = normalizeLauncherSize(opts.launcherSize);
    if (typeof opts.smartPlacementEnabled === "boolean") state.smartEnabled = opts.smartPlacementEnabled;
    if (opts.smartPlacementMode === "smooth" || opts.smartPlacementMode === "hide") state.smartMode = opts.smartPlacementMode;
    if (typeof opts.bubbleText === "string") state.bubbleText = opts.bubbleText.slice(0, 80);
    if (typeof opts.logoUrl === "string") state.logoUrl = opts.logoUrl;
    if (typeof opts.fontFamily === "string" && safeFontFamily(opts.fontFamily)) state.fontFamily = safeFontFamily(opts.fontFamily);
    if (typeof opts.fontUrl === "string" && safeFontUrl(opts.fontUrl)) state.fontUrl = safeFontUrl(opts.fontUrl);
    if (typeof opts.autoOpen === "boolean" && opts.autoOpen) setTimeout(function () { setOpen(true); }, 300);
    build();
  }

  function init(opts) {
    if (state.destroyed) return;
    if (state.loaded) {
      if (opts && opts.tenantId && opts.tenantId !== state.tenantId) return;
      if (opts && opts.bubbleText && state.launcher) {
        state.bubbleText = String(opts.bubbleText).slice(0, 80);
        var initTxt = state.launcher.querySelector(".txt");
        if (initTxt) initTxt.textContent = state.bubbleText;
        state.launcher.setAttribute("aria-label", isMascotStyle() ? launcherLabel() : defaultBubbleText());
      }
      if (opts && opts.autoOpen) setOpen(true);
      return;
    }
    applyConfig(opts);
  }

  function destroy() {
    if (state.destroyed) return;
    flushWidgetEvents();
    state.destroyed = true;
    if (state.eventTimer) { clearTimeout(state.eventTimer); state.eventTimer = null; }
    if (state.identityTimer) { clearInterval(state.identityTimer); state.identityTimer = null; }
    if (state.fontFamily) {
      var fontStyle = d.getElementById("botler-widget-font-face");
      if (fontStyle && fontStyle.parentNode) fontStyle.parentNode.removeChild(fontStyle);
    }
    state.smartEnabled = false;
    state.placementSeq++;
    if (state.placementTimer) { clearTimeout(state.placementTimer); state.placementTimer = null; }
    if (state.placementLoadTimer) { clearTimeout(state.placementLoadTimer); state.placementLoadTimer = null; }
    if (state.placementResizeTimer) { clearTimeout(state.placementResizeTimer); state.placementResizeTimer = null; }
    if (state.routeResizeTimer) { clearTimeout(state.routeResizeTimer); state.routeResizeTimer = null; }
    if (state.placementAbort) {
      try { state.placementAbort.abort(); } catch (e) {}
      state.placementAbort = null;
    }
    if (state.holdTimer) { clearTimeout(state.holdTimer); state.holdTimer = null; }
    if (state.pendingPttTimer) { clearTimeout(state.pendingPttTimer); state.pendingPttTimer = null; }
    if (state.configRetryTimer) { clearTimeout(state.configRetryTimer); state.configRetryTimer = null; }
    if (state.avatarRetryTimer) { clearTimeout(state.avatarRetryTimer); state.avatarRetryTimer = null; }
    if (state.configAbort) {
      try { state.configAbort.abort(); } catch (e) {}
      state.configAbort = null;
    }
    state.configInflight = false;
    if (state.panelReadyTimer) { clearTimeout(state.panelReadyTimer); state.panelReadyTimer = null; }
    if (state.panelOpeningTimer) { clearTimeout(state.panelOpeningTimer); state.panelOpeningTimer = null; }
    if (state.scrimMotionTimer) { clearTimeout(state.scrimMotionTimer); state.scrimMotionTimer = null; }
    state.pttPointer = null;
    state.pendingPtt = null;
    if (placementHistoryCleanup) {
      try { placementHistoryCleanup(); } catch (e) {}
      placementHistoryCleanup = null;
    }
    unlockPageScroll();
    var fns = teardownFns;
    teardownFns = [];
    for (var i = 0; i < fns.length; i++) {
      try { fns[i](); } catch (e) {}
    }
    if (state.avatar) {
      try { state.avatar.destroy(); } catch (e) {}
      state.avatar = null;
    }
    if (state.avatarScriptEl) {
      try { if (state.avatarScriptEl.parentNode) state.avatarScriptEl.parentNode.removeChild(state.avatarScriptEl); } catch (e) {}
      state.avatarScriptEl = null;
    }
    if (state.iframe) {
      try { state.iframe.src = "about:blank"; } catch (e) {}
    }
    if (state.host && state.host.parentNode) {
      try { state.host.parentNode.removeChild(state.host); } catch (e) {}
    }
    state.open = false;
    state.panel = null;
    state.iframe = null;
    state.launcher = null;
    state.scrim = null;
    state.hud = null;
    state.host = null;
    state.shadow = null;
    state.loaded = false;
    state.placementHistoryHooked = false;
    state.widgetReady = false;
    state.appearanceReady = false;
    state.pendingOpen = false;
    state.panelIframeSrc = "";
    state.panelIframeStarted = false;
    state.panelOpening = false;
    state.panelReadyPending = false;
    state.assistantState = null;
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
    destroy: destroy,
    version: VERSION,
  };
  w.AIReceptionist = api;
  if (!w.BotlerWidget) w.BotlerWidget = api;
  try {
    (preQueue || []).forEach(function (item) { applyConfig(item); });
  } catch (e) {}
})(window, document);
