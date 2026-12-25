/*! Botler Widget Loader legacy alias -> v3.1.0 (widget-dc3b633b9c.js) */
(function (w, d) {
  "use strict";
  if (w.AIReceptionist && w.AIReceptionist.__loaded) return;
  var cur = d.currentScript;
  var src = (cur && cur.src) || "";
  var base = src ? src.replace(/\/widget(?:-[a-z0-9]+)?\.js(\?.*)?$/, "") : (w.location ? w.location.origin : "");
  if (!w.AIReceptionist) {
    w.AIReceptionist = {
      _q: [],
      init: function (o) { (this._q = this._q || []).push(o); if (this.__ready && this._init) this._init(o); },
      open: function () { (this._q = this._q || []).push({ __open: true }); if (this.__ready && this._open) this._open(); },
      close: function () { (this._q = this._q || []).push({ __close: true }); if (this.__ready && this._close) this._close(); }
    };
  }
  if (!w.BotlerWidget) w.BotlerWidget = w.AIReceptionist;
  var s = d.createElement("script");
  s.src = base + "/widget-dc3b633b9c.js?v=3.1.0";
  s.async = true;
  (d.head || d.documentElement).appendChild(s);
})(window, document);
