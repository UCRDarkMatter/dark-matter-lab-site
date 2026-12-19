/* Noble Liquid Properties: user interface. Physics in thermo-physics.js. */
(function () {
  'use strict';
  var P = window.ThermoPhysics, C = P.C, NAV = 6.02214076e23;
  var $ = function (s) { return document.querySelector(s); };
  var NAME = { Ar: 'Argon', Xe: 'Xenon', N2: 'Nitrogen' }, SYM = { Ar: 'Ar', Xe: 'Xe', N2: 'N₂' };
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺' };
  function sup(s) { return String(s).split('').map(function (c) { return SUP[c] || c; }).join(''); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(x, d) {
    if (x == null || !isFinite(x)) return '–'; if (x === 0) return '0';
    var a = Math.abs(x); d = d == null ? 4 : d;
    if (a >= 1e6 || a < 1e-3) return x.toExponential(d - 1).replace('e', '×10^').replace(/\^\+?(-?\d+)/, function (_, e) { return sup(e); });
    return (+x.toPrecision(d)).toLocaleString('en-US', { maximumFractionDigits: 8 });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function download(name, header, rows, meta) {
    var lines = (meta || []).map(function (m) { return '# ' + m; });
    lines.push(header.join(','));
    rows.forEach(function (r) { lines.push(r.map(function (v) { return typeof v === 'number' ? (isFinite(v) ? (+v.toPrecision(8)).toString() : '') : '"' + String(v).replace(/"/g, '""') + '"'; }).join(',')); });
    var a = el('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------------------------------------------------------------- units */
  // gauge units are relative to standard atmospheric pressure (101.325 kPa); plots with a log pressure axis use the matching
  // absolute unit (bar, psia, kPa), since gauge pressures can be negative
  var ATM = 101325;
  var PU = { bar: 1e5, atm: 101325, kPa: 1e3, MPa: 1e6, psia: 6894.757293, Torr: 133.322368, barg: 1e5, psig: 6894.757293, kPag: 1e3 };
  var GAUGE = { barg: 'bar', psig: 'psia', kPag: 'kPa' };
  function pUnit() { return $('#t-Pu').value; }
  function pLabel(u) { return u === 'kPag' ? 'kPa(g)' : u; }
  function off(u) { return GAUGE[u] ? ATM : 0; }
  function toPa(v) { var u = pUnit(); return v * PU[u] + off(u); }
  function fromPa(v) { var u = pUnit(); return (v - off(u)) / PU[u]; }
  function pUnitA() { var u = pUnit(); return GAUGE[u] || u; }          // absolute unit for plot axes
  function toPaA(v) { return v * PU[pUnitA()]; }
  function fromPaA(v) { return v / PU[pUnitA()]; }
  function tUnit() { return $('#t-Tu').value; }
  function toK(v) { return tUnit() === 'C' ? v + 273.15 : v; }
  function fromK(v) { return tUnit() === 'C' ? v - 273.15 : v; }
  function pStr(pa) { return fmt(fromPa(pa), 5) + ' ' + pLabel(pUnit()); }
  function tStr(K) { return tUnit() === 'C' ? fmt(K - 273.15, 5) + ' °C' : fmt(K, 5) + ' K'; }
  function amount(s) {
    s = String(s || '').trim().toLowerCase().replace(/\s+/g, '');
    var f = 1;
    if (/ppm$/.test(s)) { f = 1e-6; s = s.slice(0, -3); } else if (/ppb$/.test(s)) { f = 1e-9; s = s.slice(0, -3); } else if (/%$/.test(s)) { f = 1e-2; s = s.slice(0, -1); }
    var v = parseFloat(s); return isFinite(v) && v > 0 ? v * f : 0;
  }
  function readX() {
    var a = C.map(function (c) { return amount($('#t-x' + c).value); });
    if (document.querySelector('input[name="t-basis"]:checked').value === 'mass') a = a.map(function (w, i) { return w / P.fluids()[C[i]].M; });
    var s = a[0] + a[1] + a[2]; if (!(s > 0)) return null;
    return a.map(function (v) { return v / s; });
  }
  function compStr(x) {
    var parts = [];
    C.forEach(function (c, i) {
      if (!(x[i] > 0)) return;
      var v = x[i], t = v >= 0.001 ? fmt(v, 4) : v >= 1e-6 ? fmt(v * 1e6, 3) + ' ppm' : fmt(v * 1e9, 3) + ' ppb';
      parts.push(SYM[c] + ' ' + t);
    });
    return parts.join(', ');
  }
  function majority(x) { var k = 0; for (var i = 1; i < 3; i++) if (x[i] > x[k]) k = i; return C[k]; }

  /* ---------------------------------------------------------------- plotting */
  var PAL = { light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6'], dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9'] };
  function dark() { return document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  function color(i) { var p = dark() ? PAL.dark : PAL.light; return p[i % p.length]; }
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888'; }
  function ticks(a, b, n) {
    var span = b - a, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = n / span * step;
    if (err <= 0.15) step *= 10; else if (err <= 0.35) step *= 5; else if (err <= 0.75) step *= 2;
    var out = []; for (var t = Math.ceil(a / step) * step; t <= b + step * 1e-9; t += step) out.push(+t.toPrecision(12));
    return out;
  }
  function logTicks(a, b) { var out = []; for (var e = Math.ceil(Math.log10(a) - 1e-9); e <= Math.floor(Math.log10(b) + 1e-9); e++) out.push(Math.pow(10, e)); while (out.length > 8) out = out.filter(function (_, i) { return i % 2 === 0; }); return out; }
  function tickLabel(t, log) {
    if (log) { var e = Math.round(Math.log10(t)); return e >= -2 && e <= 3 ? String(+t.toPrecision(3)) : '10' + sup(String(e)); }
    var a = Math.abs(t); if (a >= 1e5 || (a < 1e-2 && a > 0)) { var ex = Math.floor(Math.log10(a) + 1e-9), m = +(t / Math.pow(10, ex)).toPrecision(3); return m + 'e' + ex; }
    return String(+t.toPrecision(6));
  }
  /* cfg: {series: [{name, x, y, color, dash, width}], xlab, ylab, logx, logy, xmin, xmax, ymin, ymax, legend, marks: [{x, label}],
          points: [{x, y, label, color, r}], labels: [{x, y, text}]} */
  function plot(cv, cfg) {
    var wrap = cv.parentNode, W = wrap.clientWidth || 700, H = cfg.height || Math.max(280, Math.min(440, W * 0.58)), dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    var L = 68, R = 14, T = 12, B = 42, pw = W - L - R, ph = H - T - B, ink = css('--ink'), muted = css('--muted'), line = css('--line');
    var xs = cfg.series.filter(function (s) { return s.x && s.x.some(function (v, i) { return isFinite(v) && isFinite(s.y[i]); }); });
    if (!xs.length && !(cfg.points || []).length) { c.fillStyle = muted; c.font = '14px Roboto, sans-serif'; c.fillText(cfg.empty || 'Nothing to show', L + 10, T + 30); cv._plot = null; if (cfg.legend) cfg.legend.innerHTML = ''; return; }
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    function okx(v) { return isFinite(v) && (!cfg.logx || v > 0); } function oky(v) { return isFinite(v) && (!cfg.logy || v > 0); }
    xs.forEach(function (s) { for (var i = 0; i < s.x.length; i++) if (okx(s.x[i]) && oky(s.y[i])) { x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]); y0 = Math.min(y0, s.y[i]); y1 = Math.max(y1, s.y[i]); } });
    (cfg.points || []).forEach(function (p) {
      if (!okx(p.x) || !oky(p.y)) return;
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      var lo = p.yerr ? p.y - p.yerr[0] : p.y, hi = p.yerr ? p.y + p.yerr[1] : p.y;
      if (p.lower) hi = p.y * (cfg.logy ? 1.5 : 1.05);
      if (oky(lo)) y0 = Math.min(y0, lo); y1 = Math.max(y1, hi);
    });
    if (cfg.xmin != null) x0 = cfg.xmin; if (cfg.xmax != null) x1 = cfg.xmax;
    if (!(x1 > x0)) { x1 = x0 * 1.1 + 1; x0 = x0 * 0.9 - (cfg.logx ? 0 : 1); }
    if (cfg.logy) { if (cfg.ymin == null) y0 = y0 / 1.6; if (cfg.ymax == null) y1 = y1 * 1.6; }
    else { var pad = (y1 - y0) * 0.06 || Math.abs(y1) * 0.05 || 1; if (cfg.ymin == null) y0 -= pad; if (cfg.ymax == null) y1 += pad; }
    if (cfg.ymin != null) y0 = cfg.ymin; if (cfg.ymax != null) y1 = cfg.ymax;
    if (!(y1 > y0)) { y1 = y0 + 1; }
    var lx = function (v) { return cfg.logx ? Math.log10(v) : v; }, ly = function (v) { return cfg.logy ? Math.log10(v) : v; };
    var X = function (x) { return L + (lx(x) - lx(x0)) / (lx(x1) - lx(x0)) * pw; };
    var Y = function (y) { return T + ph - (ly(y) - ly(y0)) / (ly(y1) - ly(y0)) * ph; };
    c.font = '12px Roboto, sans-serif'; c.fillStyle = muted; c.strokeStyle = line; c.lineWidth = 1;
    var xt = cfg.xticks ? cfg.xticks.filter(function (t) { return t >= x0 && t <= x1; }) : cfg.logx ? logTicks(x0, x1) : ticks(x0, x1, Math.max(3, Math.floor(pw / 90)));
    xt.forEach(function (t) { var x = X(t); c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke(); c.textAlign = 'center'; c.fillText(cfg.xticks ? String(t) : tickLabel(t, cfg.logx), x, T + ph + 16); });
    var yt = cfg.logy ? logTicks(y0, y1) : ticks(y0, y1, Math.max(3, Math.floor(ph / 55)));
    yt.forEach(function (t) { var y = Y(t); c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); c.textAlign = 'right'; c.fillText(tickLabel(t, cfg.logy), L - 6, y + 4); });
    c.fillStyle = ink; c.textAlign = 'center'; c.fillText(cfg.xlab || '', L + pw / 2, H - 6);
    c.save(); c.translate(13, T + ph / 2); c.rotate(-Math.PI / 2); c.fillText(cfg.ylab || '', 0, 0); c.restore();
    c.save(); c.beginPath(); c.rect(L, T, pw, ph); c.clip();
    (cfg.marks || []).forEach(function (m, k) {
      if (!okx(m.x)) return;
      var x = X(m.x); c.strokeStyle = muted; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke(); c.setLineDash([]);
      c.fillStyle = muted; var right = x > L + pw - c.measureText(m.label).width - 10; c.textAlign = right ? 'right' : 'left'; c.fillText(m.label, right ? x - 4 : x + 4, T + 14 + (k % 3) * 14);
    });
    (cfg.labels || []).forEach(function (t) { if (!okx(t.x) || !oky(t.y)) return; c.fillStyle = muted; c.font = 'italic 13px Roboto, sans-serif'; c.textAlign = 'center'; c.fillText(t.text, X(t.x), Y(t.y)); c.font = '12px Roboto, sans-serif'; });
    xs.forEach(function (s, k) {
      c.strokeStyle = s.color || color(k); c.lineWidth = s.width || 2; c.setLineDash(s.dash || []); c.lineJoin = 'round';
      c.beginPath(); var pen = false;
      for (var i = 0; i < s.x.length; i++) {
        if (!okx(s.x[i]) || !oky(s.y[i])) { pen = false; continue; }
        var px = X(s.x[i]), py = Y(s.y[i]);
        if (!pen) { c.moveTo(px, py); pen = true; } else c.lineTo(px, py);
      }
      c.stroke(); c.setLineDash([]);
    });
    (cfg.points || []).forEach(function (p) {
      if (!okx(p.x) || !oky(p.y)) return;
      var px = X(p.x), py = Y(p.y), r = p.r || 4.5, col = p.color || ink;
      if (p.yerr) {            // vertical error bar with caps
        var ya = Y(Math.max(p.y - p.yerr[0], cfg.logy ? p.y * 1e-3 : -Infinity)), yb = Y(p.y + p.yerr[1]);
        c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, ya); c.lineTo(px, yb); c.moveTo(px - 4, ya); c.lineTo(px + 4, ya); c.moveTo(px - 4, yb); c.lineTo(px + 4, yb); c.stroke();
      }
      if (p.lower) {           // lower limit: arrow pointing up
        c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - 18); c.moveTo(px - 4, py - 13); c.lineTo(px, py - 18); c.lineTo(px + 4, py - 13); c.stroke();
      }
      c.beginPath();
      if (p.shape === 'square') c.rect(px - r * 0.85, py - r * 0.85, r * 1.7, r * 1.7);
      else if (p.shape === 'diamond') { c.moveTo(px, py - r * 1.2); c.lineTo(px + r * 1.2, py); c.lineTo(px, py + r * 1.2); c.lineTo(px - r * 1.2, py); c.closePath(); }
      else if (p.shape === 'triangle') { c.moveTo(px, py - r * 1.2); c.lineTo(px + r * 1.1, py + r * 0.8); c.lineTo(px - r * 1.1, py + r * 0.8); c.closePath(); }
      else c.arc(px, py, r, 0, 2 * Math.PI);
      c.fillStyle = col; c.fill();
      c.lineWidth = 1.5; c.strokeStyle = css('--bg'); c.stroke();
      if (p.label) {
        c.fillStyle = ink; c.font = '12px Roboto, sans-serif';
        var right = p.anchor === 'left' || px > L + pw - c.measureText(p.label).width - 14, below = p.below;
        c.textAlign = right ? 'right' : 'left'; c.fillText(p.label, right ? px - 8 : px + 8, below ? py + 16 : py - 7);
      }
    });
    c.restore();
    c.strokeStyle = muted; c.strokeRect(L + 0.5, T + 0.5, pw, ph);
    if (cfg.legend) {
      cfg.legend.innerHTML = '';
      var named = xs.filter(function (s) { return s.name; });
      if (named.length > 1 || cfg.alwaysLegend) xs.forEach(function (s, k) {
        if (!s.name) return;
        var it = el('span', 'sx-key'), sw = el('i'); sw.style.borderColor = s.color || color(k); if (s.dash) sw.style.borderTopStyle = 'dashed';
        it.appendChild(sw); it.appendChild(document.createTextNode(s.name)); cfg.legend.appendChild(it);
      });
      var seen = {};
      (cfg.points || []).forEach(function (p) {           // data points with a name get a legend entry
        if (!p.name || seen[p.name] || !okx(p.x) || !oky(p.y)) return; seen[p.name] = 1;
        var it = el('span', 'sx-key'), sw = el('b', 'tp-dot' + (p.shape ? ' tp-' + p.shape : '')); sw.style.background = p.color || ink;
        it.appendChild(sw); it.appendChild(document.createTextNode(p.name)); cfg.legend.appendChild(it);
      });
    }
    cv._plot = { cfg: cfg, X: X, Y: Y, x0: x0, x1: x1, L: L, pw: pw, T: T, ph: ph, series: xs, lx: lx };
    if (!cv._hover) {
      cv._hover = true;
      var tip = el('div', 'sx-tip'); tip.hidden = true; wrap.appendChild(tip);
      cv.addEventListener('mousemove', function (ev) {
        var p = cv._plot; if (!p) return;
        var r = cv.getBoundingClientRect(), mx = ev.clientX - r.left;
        if (mx < p.L || mx > p.L + p.pw) { tip.hidden = true; return; }
        var f = (mx - p.L) / p.pw, xv = p.cfg.logx ? Math.pow(10, p.lx(p.x0) + f * (p.lx(p.x1) - p.lx(p.x0))) : p.x0 + f * (p.x1 - p.x0), rowsH = [];
        p.series.forEach(function (s, k) {
          if (!s.name) return;
          var best = -1, bd = Infinity;
          for (var i = 0; i < s.x.length; i++) { if (!isFinite(s.y[i])) continue; var d = Math.abs(p.X(s.x[i]) - mx); if (d < bd) { bd = d; best = i; } }
          if (best < 0 || bd > 12) return;
          rowsH.push('<span class="sx-sw" style="background:' + (s.color || color(k)) + '"></span>' + esc(s.name) + ': <b>' + fmt(s.y[best], 4) + '</b>' + (p.cfg.hoverX ? ' at ' + fmt(s.x[best], 4) : ''));
        });
        if (!rowsH.length) { tip.hidden = true; return; }
        tip.innerHTML = '<div>' + esc(p.cfg.xname || p.cfg.xlab || 'x') + ' = ' + fmt(xv, 4) + '</div>' + rowsH.slice(0, 8).join('<br>');
        tip.hidden = false; tip.style.left = Math.min(mx + 14, r.width - tip.offsetWidth - 4) + 'px'; tip.style.top = (ev.clientY - r.top + 10) + 'px';
      });
      cv.addEventListener('mouseleave', function () { tip.hidden = true; });
    }
  }

  /* ---------------------------------------------------------------- properties */
  function lamNow() { var v = parseFloat($('#t-lam').value); return isFinite(v) && v > 0 ? v : 128; }
  var PROPS = [
    { k: 'rho', lab: 'Density', unit: 'g/cm³', f: function (s) { return s.rhom / 1000; } },
    { k: 'rhon', lab: 'Number density', unit: 'cm⁻³', f: function (s) { return s.rho * NAV * 1e-6; } },
    { k: 'n', lab: 'Refractive index', unit: '', opt: true, f: function (s, o) { return o.n; } },
    { k: 'ng', lab: 'Group index', unit: '', opt: true, f: function (s, o) { return o.ng; } },
    { k: 'vg', lab: 'Group velocity', unit: 'cm/ns', opt: true, f: function (s, o) { return o.vg * 1e-7; } },
    { k: 'Lray', lab: 'Rayleigh scattering length', unit: 'cm', opt: true, f: function (s, o) { return o.Lray * 100; } },
    { k: 'epsS', lab: 'Static dielectric constant', unit: '', opt: true, f: function (s, o) { return o.epsS; } },
    { k: 'kT', lab: 'Isothermal compressibility', unit: 'GPa⁻¹', f: function (s) { return s.kT * 1e9; } },
    { k: 'beta', lab: 'Thermal expansion coefficient', unit: '10⁻³ K⁻¹', f: function (s) { return s.beta * 1e3; } },
    { k: 'cp', lab: 'Isobaric heat capacity', unit: 'J/(mol·K)', f: function (s) { return s.cp; } },
    { k: 'cv', lab: 'Isochoric heat capacity', unit: 'J/(mol·K)', f: function (s) { return s.cv; } },
    { k: 'gam', lab: 'Heat capacity ratio cp/cv', unit: '', f: function (s) { return s.cp / s.cv; } },
    { k: 'w', lab: 'Speed of sound', unit: 'm/s', f: function (s) { return s.w; } },
    { k: 'eta', lab: 'Viscosity', unit: 'µPa·s', tr: true, f: function (s, o, t) { return t ? t.eta * 1e6 : NaN; } },
    { k: 'lambda', lab: 'Thermal conductivity', unit: 'mW/(m·K)', tr: true, f: function (s, o, t) { return t ? t.lambda * 1e3 : NaN; } },
    { k: 'Z', lab: 'Compressibility factor Z', unit: '', f: function (s) { return s.Z; } },
    { k: 'jt', lab: 'Joule–Thomson coefficient', unit: 'K/MPa', f: function (s) { return s.jt * 1e6; } }
  ];
  function propByKey(k) { for (var i = 0; i < PROPS.length; i++) if (PROPS[i].k === k) return PROPS[i]; return PROPS[0]; }

  /* phase columns for a computed phase state */
  function columns(ps) {
    var x = ps.z, out = [];
    if (ps.pure) {
      if (ps.phase === 'liquid') out.push({ name: 'Liquid', ph: 'liq', x: x });
      else if (ps.phase === 'vapour') out.push({ name: 'Vapour', ph: 'vap', x: x });
      else if (ps.phase === 'supercritical') out.push({ name: 'Supercritical fluid', ph: 'auto', x: x });
      else if (ps.phase === 'solid') out.push({ name: 'Solid', ph: 'solid', x: x });
      else { out.push({ name: 'Saturated liquid', ph: 'liq', x: x }); out.push({ name: 'Saturated vapour', ph: 'vap', x: x }); }
      return out;
    }
    if (ps.phase === 'liquid') out.push({ name: 'Liquid', ph: 'liq', x: x });
    else if (ps.phase === 'vapour') out.push({ name: 'Vapour', ph: 'vap', x: x });
    else if (ps.phase === 'vapour + liquid' && ps.split) {
      out.push({ name: 'Liquid', ph: 'liq', x: ps.split.xa, frac: 1 - ps.split.beta });
      out.push({ name: 'Vapour', ph: 'vap', x: ps.split.xb, frac: ps.split.beta });
    } else if (ps.phase === 'solid + liquid' && ps.split) {
      out.push({ name: 'Liquid', ph: 'liq', x: ps.split.xa, frac: 1 - ps.split.beta });
      out.push({ name: 'Solid', ph: 'solid', x: ps.split.xb, frac: ps.split.beta });
    } else if (/solid/.test(ps.phase)) out.push({ name: 'Solid', ph: 'solid', x: x });
    else out.push({ name: 'Fluid', ph: 'auto', x: x });
    return out;
  }
  function evalCol(col, T, p, lam) {
    if (col.ph === 'solid') { var r = P.solidDensity(T, p, col.x); col.st = r ? { rho: r, rhom: r * P.mixM(col.x), solid: true, T: T, x: col.x } : null; return col; }
    col.st = P.densityTP(T, p, col.x, col.ph);
    if (col.st) {
      col.opt = P.optics(col.st, lam, col.ph === 'auto' ? null : col.ph);
      col.tr = P.transportMix(T, col.st.rho, col.x);
    }
    return col;
  }

  /* ---------------------------------------------------------------- main state */
  var S = {};
  function readState() {
    var x = readX(), T = toK(parseFloat($('#t-T').value)), p = toPa(parseFloat($('#t-P').value));
    return { x: x, T: T, p: p, lam: lamNow() };
  }
  function phaseLine(ps) {
    var h = '<b class="tp-ph">' + esc(ps.phase.charAt(0).toUpperCase() + ps.phase.slice(1)) + '</b>', note = '';
    var T = ps.T;
    if (ps.pure) {
      if (ps.phase === 'liquid' && ps.Tb) note = 'Subcooled by ' + fmt(ps.Tb - T, 3) + ' K below the boiling point (' + tStr(ps.Tb) + ')' + (ps.Tm ? '; ' + fmt(T - ps.Tm, 3) + ' K above the melting point.' : '.');
      else if (ps.phase === 'liquid') note = 'Compressed liquid above the critical pressure.';
      else if (ps.phase === 'vapour' && ps.Tb) note = 'Superheated by ' + fmt(T - ps.Tb, 3) + ' K above the boiling point (' + tStr(ps.Tb) + ').';
      else if (ps.phase === 'vapour' && ps.Ts) note = 'Below the triple-point pressure: the solid sublimes at ' + tStr(ps.Ts) + '.';
      else if (ps.phase === 'solid') note = ps.Tm ? 'Melts at ' + tStr(ps.Tm) + ' at this pressure.' : ps.Ts ? 'Sublimes at ' + tStr(ps.Ts) + '.' : '';
      else if (ps.phase === 'supercritical') note = 'Above the critical temperature and pressure: no distinct liquid and vapour.';
    } else {
      if (ps.phase === 'liquid' && ps.bub) note = 'Subcooled by ' + fmt(ps.bub.T - T, 3) + ' K below the bubble point (' + tStr(ps.bub.T) + ')' + (ps.liq ? '; ' + fmt(T - ps.liq.T, 3) + ' K above the freezing point.' : '.');
      else if (ps.phase === 'vapour' && ps.dew) note = fmt(T - ps.dew.T, 3) + ' K above the dew point (' + tStr(ps.dew.T) + ').';
      else if (ps.split) note = fmt(100 * ps.split.beta, 3) + '% of the moles are in the ' + (ps.split.B === 'V' ? 'vapour' : 'solid') + ' phase at equilibrium.';
    }
    return h + (note ? '<p class="sx-note">' + note + '</p>' : '');
  }

  function transTable(ps) {
    var rows = [], f, p = ps.p;
    function row(a, b, c) { rows.push('<tr><td>' + a + '</td><td class="num">' + b + '</td><td>' + (c || '') + '</td></tr>'); }
    if (ps.pure) {
      f = P.fluids()[ps.sp];
      row('Boiling point at ' + pStr(p), ps.Tb ? tStr(ps.Tb) : '–', p >= f.pc ? 'above the critical pressure' : p < f.pt ? 'below the triple-point pressure' : '');
      row('Melting point at ' + pStr(p), ps.Tm ? tStr(ps.Tm) : '–', ps.sp === 'Xe' ? 'Simon equation (Ferreira &amp; Lobo 2008)' : 'reference melting curve');
      if (ps.Ts) row('Sublimation point at ' + pStr(p), tStr(ps.Ts), P.SUB[ps.sp].src);
      if (ps.Tb) { var s = P.satP(ps.sp, p); row('Latent heat of vaporisation at ' + pStr(p), fmt(s.hvap / 1000, 4) + ' kJ/mol', fmt(s.hvap / f.M / 1000, 4) + ' J/g'); }
      row('Triple point', tStr(f.Tt) + ', ' + pStr(f.pt), 'liquid ' + fmt(f.rhoLt * f.M / 1000, 5) + ' g/cm³');
      row('Critical point', tStr(f.Tc) + ', ' + pStr(f.pc), fmt(f.rhoc * f.M / 1000, 4) + ' g/cm³');
      var T = ps.T;
      if (T >= f.Tt && T < f.Tc) { var st = P.satT(ps.sp, T); row('Vapour pressure at ' + tStr(T), pStr(st.p), ''); row('Surface tension at ' + tStr(T), fmt(P.surfaceTension(ps.sp, T) * 1e3, 4) + ' mN/m', 'saturated liquid (Mulero et al. 2012)'); }
    } else {
      if (ps.bub) row('Bubble point (boiling starts)', tStr(ps.bub.T), 'first vapour: ' + compStr(ps.bub.y));
      if (ps.dew) row('Dew point (condensation starts)', tStr(ps.dew.T), 'first liquid: ' + compStr(ps.dew.y));
      if (ps.liq) row('Freezing point (liquidus)', tStr(ps.liq.T), 'first solid: ' + compStr(ps.liq.y));
      if (ps.sol) row('Solidus (melting starts)', tStr(ps.sol.T), 'first liquid: ' + compStr(ps.sol.y));
      if (ps.frost && !ps.liquidExists) row('Frost point (vapour deposits solid)', tStr(ps.frost.T), 'first solid: ' + compStr(ps.frost.y));
      if (!ps.liquidExists) row('No liquid at this pressure', '', 'the mixture goes directly between solid and vapour');
      C.forEach(function (c, i) { if (ps.z[i] > 0) { var s = p < P.fluids()[c].pc ? P.satP(c, p) : null; if (s) row('Pure ' + NAME[c].toLowerCase() + ' boils at', tStr(s.T), 'for comparison'); } });
    }
    return '<h3>Phase transitions at ' + pStr(p) + '</h3><table class="sx-table"><tbody>' + rows.join('') + '</tbody></table>' +
      (ps.pure ? '' : '<p class="sx-note">Mixture transitions: SLV equation of state of Campestrini <i>et al.</i> (2014), anchored to the reference pure-fluid lines.' +
        (ps.z[1] > 0 && (ps.z[0] > 0 || ps.z[2] > 0) ? ' Xenon mixtures are less certain (no fitted reference mixing parameters' + (ps.z[2] > 0 ? '; N₂–Xe interaction parameters are set to zero' : '') + ').' : '') + '</p>');
  }

  function propTable(cols, lam) {
    var head = '<tr><th>Property</th>' + cols.map(function (c) { return '<th class="num">' + esc(c.name) + '</th>'; }).join('') + '<th>Unit</th></tr>';
    var rows = [], csv = [];
    function row(lab, vals, unit, note) {
      rows.push('<tr><td>' + lab + (note ? '<br><span class="tp-g">' + note + '</span>' : '') + '</td>' + vals.map(function (v) { return '<td class="num">' + (typeof v === 'string' ? v : fmt(v, 5)) + '</td>'; }).join('') + '<td>' + unit + '</td></tr>');
      csv.push([lab.replace(/<[^>]+>/g, '')].concat(vals.map(function (v) { return typeof v === 'string' ? v.replace(/<[^>]+>/g, '') : v; }), [unit]));
    }
    if (cols.some(function (c) { return c.frac != null; })) row('Share of the moles', cols.map(function (c) { return c.frac != null ? fmt(100 * c.frac, 4) + '%' : '–'; }), '');
    row('Composition (mole fraction)', cols.map(function (c) { return compStr(c.x); }), '');
    row('Molar mass', cols.map(function (c) { return P.mixM(c.x) * 1000; }), 'g/mol');
    function v(fn) { return cols.map(function (c) { if (!c.st) return NaN; if (c.st.solid && !fn.solid) return '–'; try { return fn(c.st, c.opt, c.tr); } catch (e) { return NaN; } }); }
    var dens = function (s) { return s.rhom / 1000; }; dens.solid = true;
    row('Density', v(dens), 'g/cm³', cols.some(function (c) { return c.ph === 'solid'; }) ? 'solid: SLV estimate scaled to the liquid at the triple point' : '');
    var md = function (s) { return s.rho / 1000; }; md.solid = true; row('Molar density', v(md), 'mol/L');
    var nd = function (s) { return s.rho * NAV * 1e-6; }; nd.solid = true; row('Number density', v(nd), 'cm⁻³');
    row('Compressibility factor Z = pv/RT', v(function (s) { return s.Z; }), '');
    row('Isothermal compressibility κ<sub>T</sub>', v(function (s) { return s.kT * 1e9; }), 'GPa⁻¹');
    row('Thermal expansion coefficient β', v(function (s) { return s.beta * 1e3; }), '10⁻³ K⁻¹');
    row('Isobaric heat capacity c<sub>p</sub>', v(function (s) { return s.cp; }), 'J/(mol·K)');
    row('', v(function (s) { return s.cp / s.M / 1000; }), 'J/(g·K)');
    row('Isochoric heat capacity c<sub>v</sub>', v(function (s) { return s.cv; }), 'J/(mol·K)');
    row('Speed of sound', v(function (s) { return s.w; }), 'm/s');
    row('Joule–Thomson coefficient', v(function (s) { return s.jt * 1e6; }), 'K/MPa');
    row('Viscosity', v(function (s, o, t) { return t ? t.eta * 1e6 : NaN; }), 'µPa·s', cols.some(function (c) { return c.tr && c.tr.approx; }) ? 'mixtures: mole-fraction weighted at equal reduced density (indicative)' : '');
    row('Thermal conductivity', v(function (s, o, t) { return t ? t.lambda * 1e3 : NaN; }), 'mW/(m·K)');
    row('Refractive index n at ' + fmt(lam, 4) + ' nm', v(function (s, o) { return o.n; }), '');
    row('Group index n − λ dn/dλ', v(function (s, o) { return o.ng; }), '');
    row('Group velocity', v(function (s, o) { return o.vg * 1e-7; }), 'cm/ns');
    row('Rayleigh scattering length', v(function (s, o) { return o.Lray * 100; }), 'cm');
    if (cols.some(function (c) { return c.opt && isFinite(c.opt.LrayConc); })) {
      row('&nbsp;&nbsp;from density fluctuations alone', v(function (s, o) { return o.LrayDens * 100; }), 'cm');
      row('&nbsp;&nbsp;from concentration fluctuations alone', v(function (s, o) { return o.LrayConc * 100; }), 'cm');
    }
    row('Static dielectric constant', v(function (s, o) { return o.epsS; }), '', 'Clausius–Mossotti with static polarisabilities');
    var warn = '';
    cols.forEach(function (c) {
      if (!c.st) warn += '<p class="tp-warn">No ' + esc(c.name.toLowerCase()) + ' density root at this state (outside the metastable range of the equation of state).</p>';
      if (c.opt && c.opt.absorbed.length) warn += '<p class="tp-warn">' + c.opt.absorbed.map(function (s) { return NAME[s]; }).join(' and ') + (c.opt.absorbed.length > 1 ? ' absorb' : ' absorbs') + ' at ' + fmt(lam, 4) +
        ' nm (resonance absorption; this is how xenon shifts argon scintillation light). Its refractivity is left out of the optical values, which are therefore those of the rest of the mixture.</p>';
    });
    if (lam < 140 && cols.some(function (c) { return c.x[0] > 0 && c.ph !== 'solid'; })) warn += '<p class="sx-note">Argon below 140 nm: the refractive index rests on one measurement (n = 1.364 ± 0.005 at 127 nm, from the group velocity) and the chosen dispersion model.</p>';
    if (cols.some(function (c) { return c.x[1] > 0; }) && lam < 300 && lam >= P.lamMin('Xe')) warn += '<p class="sx-note">Xenon in the ultraviolet: gas-phase dispersion scaled by density (Lorentz–Lorenz), as in fluorescence_sim.C; measured LXe values at 175–178 nm range from about 1.6 to 1.7.</p>';
    return { html: '<h3>Properties at ' + tStr(cols[0].st ? cols[0].st.T : S.T) + ', ' + pStr(S.p) + '</h3><div style="overflow-x:auto"><table class="sx-table tp-cols"><thead>' + head + '</thead><tbody>' + rows.join('') + '</tbody></table></div>' + warn, csv: csv };
  }

  function run() {
    var st = readState();
    if (!st.x) { $('#t-phase').innerHTML = '<b class="tp-ph">Enter a composition</b>'; return; }
    if (!(st.T > 0) || !(st.p > 0)) { $('#t-phase').innerHTML = '<b class="tp-ph">Enter a positive temperature and pressure</b>'; return; }
    P.setArDispersion($('#t-ardisp').value);
    S = st;
    var ps = P.phaseState(st.T, st.p, st.x);
    S.ps = ps;
    $('#t-phase').innerHTML = phaseLine(ps);
    $('#t-trans').innerHTML = transTable(ps);
    var cols = columns(ps).map(function (c) { return evalCol(c, st.T, st.p, st.lam); });
    S.cols = cols;
    var pt = propTable(cols, st.lam); S.table = pt.csv;
    $('#t-props').innerHTML = pt.html;
    S.diagramKey = null;
    opticsPanel();
    dataTable();
    drawDiagram();
    sweep();
  }

  /* ---------------------------------------------------------------- property curve */
  var GEN = 0;
  function classifyPure(sp, T, p) {
    var f = P.fluids()[sp];
    if (p < f.pt) { var Ts = P.subT(sp, p); return T > Ts ? 'vap' : 'solid'; }
    var Tm = P.meltT(sp, p); if (Tm != null && T < Tm) return 'solid';
    if (p >= f.pc) return T > f.Tc ? 'auto' : 'liq';
    var s = P.satP(sp, p); return T < s.T ? 'liq' : 'vap';
  }
  function classifyMix(ps) {
    var ph = ps.phase;
    if (ph === 'liquid') return 'liq'; if (ph === 'vapour') return 'vap'; if (/supercritical/.test(ph)) return 'auto';
    if (ph === 'solid') return 'solid'; return null;
  }
  function sweepDefaults(ax) {
    var x = S.x, ps = S.ps, pu = pUnit();
    if (ax === 'T') {
      // the range of the phase the state is in: liquid from freezing to boiling, vapour from boiling upwards
      var lo, hi, liq = S.cols && S.cols.length === 1 && S.cols[0].ph === 'liq', vap = S.cols && S.cols.length === 1 && S.cols[0].ph === 'vap';
      if (ps.pure) {
        var f = P.fluids()[ps.sp], tb = ps.Tb, tm = ps.Tm || ps.Ts || f.Tt;
        if (liq && tb) { lo = tm; hi = tb - 1e-3; } else if (vap && tb) { lo = tb + 1e-3; hi = Math.max(3 * tb, 300); } else { lo = tm; hi = Math.max(f.Tc * 1.3, 300); }
      } else {
        var tf = ps.liq ? ps.liq.T : ps.frost ? ps.frost.T : 50, tbb = ps.bub ? ps.bub.T : null, td = ps.dew ? ps.dew.T : null;
        if (liq && tbb) { lo = tf; hi = tbb - 1e-3; } else if (vap && td) { lo = td + 1e-3; hi = Math.max(3 * td, 300); } else { lo = tf; hi = td ? 1.2 * td : 300; }
      }
      var pad = 0.02 * (hi - lo);
      return [+fromK(lo + pad * 0.05).toFixed(2), +fromK(hi).toFixed(2)];
    }
    if (ax === 'P') return [+fromPaA(1e4).toPrecision(3), +fromPaA(1e7).toPrecision(3)];
    if (ax === 'lam') { var m = 0; C.forEach(function (c, i) { if (x[i] > 0) m = Math.max(m, P.lamMin(c)); }); return [Math.ceil(m), 700]; }
    return [1e-7, 0.1];
  }
  function sweep() {
    var gen = ++GEN, ax = $('#t-xax').value, prop = propByKey($('#t-y').value), lam = S.lam;
    $('#t-dop-wrap').hidden = ax !== 'x';
    var x0 = parseFloat($('#t-x0').value), x1 = parseFloat($('#t-x1').value);
    if (!isFinite(x0) || !isFinite(x1) || !(x1 > x0)) { var d = sweepDefaults(ax); x0 = d[0]; x1 = d[1]; $('#t-x0').value = x0; $('#t-x1').value = x1; }
    var N = ax === 'lam' ? 200 : 81, logx = ax === 'P' || ax === 'x', grid = [];
    if (logx && x0 <= 0) x0 = x1 * 1e-6;
    for (var i = 0; i < N; i++) grid.push(logx ? x0 * Math.pow(x1 / x0, i / (N - 1)) : x0 + (x1 - x0) * i / (N - 1));
    var ys = new Array(N).fill(NaN), phs = new Array(N).fill(''), xlab, marks = [];
    var dop = $('#t-dop').value, di = C.indexOf(dop), base = S.x.slice(); base[di] = 0;
    if (ax === 'x' && !(base[0] + base[1] + base[2] > 0)) { base = [0, 0, 0]; base[dop === 'Ar' ? 2 : 0] = 1; }
    var bs = base[0] + base[1] + base[2]; base = base.map(function (v) { return v / bs; });
    xlab = ax === 'T' ? 'Temperature (' + (tUnit() === 'C' ? '°C' : 'K') + ') at ' + pStr(S.p) :
           ax === 'P' ? 'Pressure (' + pUnitA() + ') at ' + tStr(S.T) :
           ax === 'lam' ? 'Wavelength (nm)' : 'Mole fraction of ' + NAME[dop].toLowerCase() + ' in ' + (base.filter(function (v) { return v > 0; }).length === 1 ? NAME[C[base.indexOf(1)]].toLowerCase() : compStr(base));
    var ps = S.ps;
    if (ax === 'T') {
      if (ps.pure) { if (ps.Tb) marks.push({ x: fromK(ps.Tb), label: 'boils' }); if (ps.Tm) marks.push({ x: fromK(ps.Tm), label: 'melts' }); }
      else { if (ps.bub) marks.push({ x: fromK(ps.bub.T), label: 'bubble' }); if (ps.dew) marks.push({ x: fromK(ps.dew.T), label: 'dew' }); if (ps.liq) marks.push({ x: fromK(ps.liq.T), label: 'freezes' }); }
    }
    function value(T, p, x, ph) {
      if (!ph) return NaN;
      if (ph === 'solid') { if (prop.k !== 'rho' && prop.k !== 'rhon') return NaN; var r = P.solidDensity(T, p, x); if (!r) return NaN; return prop.k === 'rho' ? r * P.mixM(x) / 1000 : r * NAV * 1e-6; }
      var st = P.densityTP(T, p, x, ph); if (!st) return NaN;
      var o = prop.opt ? P.optics(st, lam, ph === 'auto' ? null : ph) : null, t = prop.tr ? P.transportMix(T, st.rho, x) : null;
      return prop.f(st, o, t);
    }
    var ncomp = S.x.filter(function (v) { return v > 0; }).length;
    var lamCol = null;
    if (ax === 'lam') { lamCol = S.cols.filter(function (c) { return c.st && !c.st.solid; })[0]; }
    var k = 0;
    $('#t-status').textContent = 'Computing…';
    function step() {
      if (gen !== GEN) return;
      var t0 = performance.now();
      while (k < N && performance.now() - t0 < 30) {
        var g = grid[k], T = S.T, p = S.p, x = S.x, ph;
        try {
          if (ax === 'T') {
            T = toK(g);
            if (ps.pure) ph = classifyPure(ps.sp, T, p);
            else {
              if (ps.liquidExists) ph = ps.dew && T > ps.dew.T ? 'vap' : ps.bub && T > ps.bub.T ? null : ps.liq && T < ps.liq.T ? (ps.sol && T < ps.sol.T ? 'solid' : null) : 'liq';
              else ph = (ps.frost || ps.dew) && T > (ps.frost || ps.dew).T ? 'vap' : null;
            }
          } else if (ax === 'P') {
            p = toPaA(g);
            ph = ncomp === 1 ? classifyPure(C[x.indexOf(1)], T, p) : classifyMix(P.phaseState(T, p, x));
          } else if (ax === 'lam') {
            if (lamCol && lamCol.st) {
              var o = P.optics(lamCol.st, g, lamCol.ph === 'auto' ? null : lamCol.ph), tt = prop.tr ? lamCol.tr : null;
              ys[k] = prop.f(lamCol.st, o, tt); phs[k] = lamCol.name;
            }
            k++; continue;
          } else {
            x = base.map(function (v, i) { return i === di ? g : v * (1 - g); });
            ph = classifyMix(P.phaseState(T, p, x));
          }
          ys[k] = value(T, p, x, ph); phs[k] = ph || 'two-phase';
        } catch (e) { ys[k] = NaN; }
        k++;
      }
      if (k < N) { $('#t-status').textContent = 'Computing… ' + Math.round(100 * k / N) + '%'; setTimeout(step, 0); return; }
      $('#t-status').textContent = ys.some(isFinite) ? '' : 'No single-phase fluid states in this range.';
      S.curve = { ax: ax, xlab: xlab, ylab: prop.lab + (prop.unit ? ' (' + prop.unit + ')' : ''), x: grid, y: ys, ph: phs, prop: prop };
      var cur = ax === 'T' ? fromK(S.T) : ax === 'P' ? fromPaA(S.p) : ax === 'lam' ? lam : S.x[di];
      var curY = NaN;
      var col0 = S.cols.filter(function (c) { return c.st && !c.st.solid; })[0];
      if (col0 && S.cols.length === 1) { try { curY = prop.f(col0.st, ax === 'lam' ? col0.opt : col0.opt, col0.tr); } catch (e) { } }
      var gx = [], gy = [];            // break the line where the phase changes
      grid.forEach(function (v, i) { if (i > 0 && phs[i] !== phs[i - 1]) { gx.push(v); gy.push(NaN); } gx.push(v); gy.push(ys[i]); });
      plot($('#t-plot'), {
        series: [{ name: prop.lab, x: gx, y: gy, color: color(0) }], xlab: xlab, ylab: S.curve.ylab, logx: logx, logy: $('#t-logy').checked,
        xname: ax === 'T' ? 'T' : ax === 'P' ? 'p' : ax === 'lam' ? 'λ' : 'x', marks: marks, legend: $('#t-legend'),
        points: isFinite(curY) && cur >= Math.min(x0, x1) && cur <= Math.max(x0, x1) ? [{ x: cur, y: curY, label: 'this state' }] : [],
        empty: 'No single-phase fluid states in this range'
      });
    }
    step();
  }

  /* ---------------------------------------------------------------- optics vs wavelength, with data */
  // Measurements. kind: 'n' refractive index, 'vg' group velocity (cm/ns), 'L' Rayleigh scattering length (cm).
  // derived: inferred from another measurement through a model; lower: an attenuation length, which includes absorption and
  // is therefore a lower limit on the scattering length.
  var SS_WL = [643.9, 578.0, 546.1, 508.6, 475.3, 435.8, 406.3, 365.0, 361.2];
  var SS_AR = { 83.81: [1.2321, 1.2328, 1.2334, 1.2341, 1.2349, 1.2361, 1.2372, 1.2392, 1.2395], 86.0: [1.2295, 1.2303, 1.2308, 1.2316, 1.2324, 1.2336, 1.2347, 1.2367, 1.2370],
                88.0: [1.2274, 1.2282, 1.2287, 1.2295, 1.2303, 1.2315, 1.2326, 1.2346, 1.2349], 90.0: [1.2256, 1.2264, 1.2269, 1.2277, 1.2285, 1.2297, 1.2308, 1.2331, 1.2326] };
  var DATA = {
    Ar: [
      { kind: 'vg', lam: 127, band: 3, T: 89, v: 13.40, e: [0.05, 0.05], ref: 'Babicz et al., arXiv:2002.09346', note: 'time of flight of scintillation light, 1/v_g = 7.46 ± 0.03 ns/m', shape: 'square' },
      { kind: 'n', lam: 128, T: 89, v: 1.357, e: [0.001, 0.001], derived: true, ref: 'Babicz et al. 2020', note: 'derived from their v_g with a dispersion model', shape: 'square' },
      { kind: 'n', lam: 127, T: 89, v: 1.364, e: [0.005, 0.005], derived: true, ref: 'Westerdale et al., arXiv:2312.07712', note: 'derived from the Babicz v_g with the visible data', shape: 'diamond' },
      { kind: 'L', lam: 128, T: 89, v: 99.9, e: [0.8, 0.8], derived: true, ref: 'Babicz et al. 2020', note: 'derived from v_g', shape: 'square' },
      { kind: 'L', lam: 128, T: 87.3, v: 99.98, e: [4.52, 3.56], ref: 'CCM, arXiv:2507.08887', note: 'fitted in situ in a 10-t LAr detector', shape: 'triangle' },
      { kind: 'L', lam: 128, T: 87, v: 66, e: [3, 3], lower: true, ref: 'Ishida et al., NIM A 384 (1997) 380', note: 'attenuation length (scattering + absorption)', shape: 'circle' }
    ],
    Xe: [
      { kind: 'n', lam: 178, T: 170, v: 1.69, e: [0.02, 0.02], ref: 'Solovov et al., NIM A 516 (2004) 462', note: 'direct measurement', shape: 'square' },
      { kind: 'L', lam: 178, T: 170, v: 36.4, e: [1.8, 1.8], lower: true, ref: 'Solovov et al. 2004', note: 'attenuation length', shape: 'square' },
      { kind: 'L', lam: 178, T: 165, v: 29, e: [2, 2], lower: true, ref: 'Ishida et al. 1997', note: 'attenuation length', shape: 'circle' }
    ]
  };
  // Liquid-xenon Sellmeier fit of Grace et al. (arXiv:1502.04213) to Sinnock & Smith's visible data and the Solovov point (triple point)
  var GRACE_XE = { T: 162.35, a0: 1.5, aUV: 0.38, aIR: 0.009, lUV: 146.9, lIR: 827.0 };
  function satLiquid(sp, T) { var s = P.satT(sp, T); return s ? s.L : null; }
  function modelAt(sp, kind, lam, T) {
    var st = satLiquid(sp, T); if (!st) return NaN;
    var o = P.optics(st, lam, 'liq');
    return kind === 'n' ? o.n : kind === 'vg' ? o.vg * 1e-7 : o.Lray * 100;
  }
  function pureSpecies(x) { for (var i = 0; i < 3; i++) if (x[i] >= 0.999) return C[i]; return null; }
  var KINDS = [['n', 'Refractive index', ''], ['vg', 'Group velocity', 'cm/ns'], ['L', 'Rayleigh scattering length', 'cm']];
  function opticsPanel() {
    var cols = (S.cols || []).filter(function (c) { return c.st && !c.st.solid; });
    var note = $('#t-optnote');
    if (!cols.length) { ['#t-opt-n', '#t-opt-vg', '#t-opt-L'].forEach(function (id) { plot($(id), { series: [], empty: 'No fluid phase at this state' }); }); note.textContent = ''; return; }
    var lmin = 0; C.forEach(function (c, i) { if (cols[0].x[i] > 1e-3) lmin = Math.max(lmin, P.lamMin(c)); });
    lmin = Math.max(Math.ceil(lmin), 100);
    var lam = []; for (var l = lmin; l <= 700; l += (l < 200 ? 0.5 : 2)) lam.push(l);
    var series = { n: [], vg: [], L: [] }, sp = pureSpecies(cols[0].x), liquid = cols[0].ph === 'liq' || (cols[0].st.rho > P.reducing(cols[0].x).rhor);
    cols.forEach(function (c, k) {
      var y = { n: [], vg: [], L: [] };
      lam.forEach(function (l) { var o = P.optics(c.st, l, c.ph === 'auto' ? null : c.ph); y.n.push(o.n); y.vg.push(o.vg * 1e-7); y.L.push(o.Lray * 100); });
      KINDS.forEach(function (q) { series[q[0]].push({ name: 'This state' + (cols.length > 1 ? ': ' + c.name.toLowerCase() : '') + ' (' + tStr(S.T) + ')', x: lam, y: y[q[0]], color: color(k), dash: k ? [6, 3] : null }); });
    });
    var pts = { n: [], vg: [], L: [] }, dcol = dark() ? '#e9edf2' : '#222';
    if (sp && liquid && DATA[sp]) {
      DATA[sp].forEach(function (d) {
        if (d.lam < lmin) return;
        pts[d.kind].push({ x: d.lam, y: d.v, yerr: d.e, lower: d.lower, shape: d.shape, color: d.derived ? color(4) : d.lower ? color(3) : dcol, r: 4.5,
                           name: d.ref.split(',')[0] + (d.derived ? ' (derived)' : d.lower ? ' (attenuation, lower limit)' : '') });
      });
      if (sp === 'Ar') {          // Sinnock & Smith at the temperature closest to this state, and the model at that temperature
        var Ts = Object.keys(SS_AR).map(Number), Tn = Ts.reduce(function (a, b) { return Math.abs(b - S.T) < Math.abs(a - S.T) ? b : a; });
        SS_AR[Tn].forEach(function (v, i) { pts.n.push({ x: SS_WL[i], y: v, yerr: [1e-4, 1e-4], color: dcol, r: 3.5, name: 'Sinnock & Smith 1969, ' + Tn + ' K' }); });
        if (Math.abs(Tn - S.T) > 0.3 || cols[0].ph !== 'liq') {
          var stT = satLiquid('Ar', Tn), yy = lam.map(function (l) { return P.optics(stT, l, 'liq').n; });
          series.n.push({ name: 'Model, saturated liquid at ' + Tn + ' K', x: lam, y: yy, color: color(1), dash: [2, 3], width: 1.5 });
        }
        // the same model at the VUV measurements' temperature, for the group velocity and scattering length
        var st89 = satLiquid('Ar', 89);
        if (Math.abs(S.T - 89) > 0.3) {
          series.vg.push({ name: 'Model, saturated liquid at 89 K', x: lam, y: lam.map(function (l) { return P.optics(st89, l, 'liq').vg * 1e-7; }), color: color(1), dash: [2, 3], width: 1.5 });
          series.L.push({ name: 'Model, saturated liquid at 89 K', x: lam, y: lam.map(function (l) { return P.optics(st89, l, 'liq').Lray * 100; }), color: color(1), dash: [2, 3], width: 1.5 });
        }
      }
      if (sp === 'Xe') {
        var g = GRACE_XE, stg = satLiquid('Xe', Math.max(g.T, P.fluids().Xe.Tt + 0.01));
        series.n.push({ name: 'Sellmeier fit to Sinnock & Smith + Solovov (Grace et al., arXiv:1502.04213), ' + g.T + ' K', x: lam, y: lam.map(function (l) {
          var l2 = l * l, e = g.a0 + g.aUV * l2 / (l2 - g.lUV * g.lUV) + g.aIR * l2 / (l2 - g.lIR * g.lIR); return e > 1 ? Math.sqrt(e) : NaN; }), color: color(2), dash: [6, 3], width: 1.5 });
        if (Math.abs(S.T - 170) > 0.3) {
          var st170 = satLiquid('Xe', 170);
          series.n.push({ name: 'Model, saturated liquid at 170 K', x: lam, y: lam.map(function (l) { return P.optics(st170, l, 'liq').n; }), color: color(1), dash: [2, 3], width: 1.5 });
          series.L.push({ name: 'Model, saturated liquid at 170 K', x: lam, y: lam.map(function (l) { return P.optics(st170, l, 'liq').Lray * 100; }), color: color(1), dash: [2, 3], width: 1.5 });
        }
      }
    }
    var common = { xlab: 'Wavelength (nm, logarithmic scale)', xname: 'λ', xmin: lmin, xmax: 700, alwaysLegend: true, height: 300, logx: true,
                   xticks: [110, 120, 130, 140, 150, 175, 200, 250, 300, 400, 500, 700] };
    function nmax(arr) { var m = 0; arr.forEach(function (s) { s.y.forEach(function (v, i) { if (s.x[i] >= Math.max(lmin, 115) && isFinite(v)) m = Math.max(m, v); }); }); return m; }
    plot($('#t-opt-n'), Object.assign({}, common, { series: series.n, points: pts.n, ylab: 'Refractive index n', legend: $('#t-opt-n-leg'), ymax: Math.min(nmax(series.n) * 1.01, 2.2) }));
    plot($('#t-opt-vg'), Object.assign({}, common, { series: series.vg, points: pts.vg, ylab: 'Group velocity (cm/ns)', legend: $('#t-opt-vg-leg'), ymin: 0 }));
    plot($('#t-opt-L'), Object.assign({}, common, { series: series.L, points: pts.L, ylab: 'Rayleigh scattering length (cm)', logy: true, legend: $('#t-opt-L-leg') }));
    S.optcurves = { lam: lam, series: series };
    note.innerHTML = sp && liquid && DATA[sp] ? 'Points: measurements (black), values derived from a measurement through a model (pink), and attenuation lengths (yellow, with an arrow), which include absorption and are therefore lower limits on the scattering length. Dotted curves: the model at the temperature of the measurements.' :
      (sp && !liquid ? 'Measurements are shown for the liquid; this state is a ' + esc(cols[0].name.toLowerCase()) + '.' : 'Measurements are shown for pure liquid argon and xenon.');
  }
  // comparison of the model with every measurement, at the conditions of the measurement
  function dataTable() {
    var rows = [], sel = $('#t-ardisp').value;
    function cell(v, d) { return isFinite(v) ? fmt(v, d) : '–'; }
    function row(sp, d, model) {
      var dev = d.lower ? (model >= d.v ? 'consistent (≥ limit)' : 'below the limit') :
        (function () { var e = model > d.v ? d.e[1] : d.e[0], z = (model - d.v) / e; return (z >= 0 ? '+' : '−') + fmt(Math.abs(z), 2) + 'σ'; })();
      rows.push('<tr><td>' + SYM[sp] + ', ' + { n: 'n', vg: 'v<sub>g</sub> (cm/ns)', L: 'L<sub>Rayleigh</sub> (cm)' }[d.kind] + '</td><td class="num">' + d.lam + ' nm, ' + d.T + ' K</td><td class="num">' +
        (d.lower ? '≥ ' : '') + fmt(d.v, 4) + (d.e[0] === d.e[1] ? ' ± ' + fmt(d.e[0], 2) : ' +' + fmt(d.e[1], 3) + '/−' + fmt(d.e[0], 3)) + '</td><td class="num">' + cell(model, 4) + '</td><td class="num">' + dev + '</td><td>' + esc(d.ref) +
        '<br><span class="tp-g">' + esc(d.note) + (d.derived ? '; not independent of the model inputs' : '') +
        (d.band ? '; emission band ' + d.lam + ' ± ' + d.band + ' nm, over which the model varies from ' + fmt(modelAt(sp, d.kind, d.lam - d.band, d.T), 4) + ' to ' + fmt(modelAt(sp, d.kind, d.lam + d.band, d.T), 4) : '') + '</span></td></tr>');
    }
    ['Ar', 'Xe'].forEach(function (sp) { DATA[sp].forEach(function (d) { row(sp, d, modelAt(sp, d.kind, d.lam, d.T)); }); });
    // Sinnock & Smith: rms deviation at each temperature
    Object.keys(SS_AR).sort(function (a, b) { return a - b; }).forEach(function (Tk) {
      var T = +Tk, st = satLiquid('Ar', T), s2 = 0, mx = 0;
      SS_AR[Tk].forEach(function (v, i) { var dn = P.optics(st, SS_WL[i], 'liq').n - v; s2 += dn * dn; mx = Math.max(mx, Math.abs(dn)); });
      rows.push('<tr><td>Ar, n</td><td class="num">361–644 nm, ' + T + ' K</td><td class="num">9 values ± 0.0001</td><td class="num">rms Δn = ' + fmt(Math.sqrt(s2 / 9) * 1e4, 2) + '×10⁻⁴</td><td class="num">max ' + fmt(mx / 1e-4, 2) + 'σ</td><td>Sinnock &amp; Smith, Phys. Rev. 181 (1969) 1297<br><span class="tp-g">used in the fit of the argon dispersion</span></td></tr>');
    });
    $('#t-datatab').innerHTML = '<table class="sx-table"><thead><tr><th>Quantity</th><th class="num">Conditions</th><th class="num">Measured</th><th class="num">Model</th><th class="num">Model − data</th><th>Source</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>' +
      '<p class="sx-note">Model: saturated liquid at the stated temperature; argon dispersion model “' + esc($('#t-ardisp').selectedOptions[0].textContent) + '”. The argon n(127–128 nm) values and the Sinnock &amp; Smith data were used to fit the argon dispersion, so agreement with them is not a test. ' +
      'The independent tests are the group velocity, the in-situ scattering length and, for xenon, the refractive index at 178 nm. The xenon dispersion is the density-scaled gas formula, with no liquid data in the fit.</p>';
  }

  /* ---------------------------------------------------------------- phase diagrams */
  var DGEN = 0, PDCACHE = {};
  function pdMode() { return document.querySelector('input[name="t-pd"]:checked').value; }
  function rangeVal(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : null; }
  function drawDiagram() {
    var mode = pdMode();
    $('#t-pair-wrap').hidden = mode !== 'tx';
    $('#t-pdP0-l').firstChild.textContent = mode === 'tx' ? 'x min ' : 'p min ';
    $('#t-pdP1-l').firstChild.textContent = mode === 'tx' ? 'x max ' : 'p max ';
    $('#t-pd-note').textContent = mode === 'tx' ? 'x is the mole fraction of the second species of the pair. Leave blank for 0 to 1; a range spanning more than two decades is drawn on a log axis.' : (GAUGE[pUnit()] ? 'Absolute pressures in ' + pUnitA() + ' (the log axis cannot show gauge pressures).' : 'Pressures in the unit chosen above.') + ' Leave blank for automatic ranges.';
    if (mode === 'pt') drawPT(); else drawTX();
  }
  function drawPT() {
    var gen = ++DGEN, x = S.x, comps = C.filter(function (c, i) { return x[i] > 0; });
    var Tlo = Infinity, Thi = 0, pmax = 0;
    comps.forEach(function (c) { var f = P.fluids()[c]; Tlo = Math.min(Tlo, 0.6 * f.Tt); Thi = Math.max(Thi, 1.15 * f.Tc); pmax = Math.max(pmax, 3 * f.pc); });
    var T0 = rangeVal('#t-pdT0'), T1 = rangeVal('#t-pdT1'), p0 = rangeVal('#t-pdP0'), p1 = rangeVal('#t-pdP1');
    var series = [], points = [], labels = [], csv = [];
    var PMX = p1 != null ? toPaA(p1) : pmax;
    comps.forEach(function (c) {
      var k = C.indexOf(c), cv = P.ptCurves(c, Math.max(PMX, 1e6)), f = P.fluids()[c];
      var cs = function (o) { return o.T.map(fromK); }, ps = function (o) { return o.p.map(fromPa); };
      series.push({ name: NAME[c] + ': boiling', x: cs(cv.sat), y: ps(cv.sat), color: color(k) });
      series.push({ name: NAME[c] + ': melting', x: cs(cv.melt), y: ps(cv.melt), color: color(k), dash: [7, 4] });
      series.push({ name: NAME[c] + ': sublimation', x: cs(cv.sub), y: ps(cv.sub), color: color(k), dash: [2, 3] });
      points.push({ x: fromK(f.Tt), y: fromPaA(f.pt), color: color(k), r: 4, label: comps.length === 1 ? 'triple point' : '', anchor: 'left', below: true });
      points.push({ x: fromK(f.Tc), y: fromPaA(f.pc), color: color(k), r: 4, label: comps.length === 1 ? 'critical point' : '', below: true });
      [['boiling', cv.sat], ['melting', cv.melt], ['sublimation', cv.sub]].forEach(function (q) { q[1].T.forEach(function (t, i) { csv.push([NAME[c] + ' ' + q[0], t, q[1].p[i]]); }); });
      if (comps.length === 1) {
        var Tm = 0.5 * (f.Tt + f.Tc), sm = P.satT(c, Tm);
        labels.push({ x: fromK(Tm), y: fromPaA(sm.p * 6), text: 'liquid' });
        labels.push({ x: fromK(Tm + 0.1 * (f.Tc - f.Tt)), y: fromPaA(sm.p / 8), text: 'vapour' });
        labels.push({ x: fromK(f.Tt * 0.85), y: fromPaA(f.pt * 20), text: 'solid' });
        labels.push({ x: fromK(f.Tc * 1.07), y: fromPaA(f.pc * 1.6), text: 'supercritical' });
      }
    });
    points.push({ x: fromK(S.T), y: fromPaA(S.p), label: 'this state', r: 5.5 });
    var cfg = {
      series: series, points: points, labels: labels, xlab: 'Temperature (' + (tUnit() === 'C' ? '°C' : 'K') + ')', ylab: 'Pressure (' + pUnitA() + ')', logy: true,
      xmin: T0 != null ? T0 : fromK(Tlo), xmax: T1 != null ? T1 : fromK(Thi), ymin: p0 != null ? p0 : fromPaA(50), ymax: p1 != null ? p1 : fromPaA(pmax),
      legend: $('#t-pdlegend'), xname: 'T', hoverX: true, alwaysLegend: true
    };
    S.pdcsv = { header: ['curve', 'T (K)', 'p (Pa)'], rows: csv };
    plot($('#t-pdplot'), cfg);
    $('#t-pdstatus').textContent = comps.length > 1 ? 'Computing the mixture envelope…' : '';
    if (comps.length < 2) return;
    // mixture: bubble and dew curves for this composition
    var key = 'pt' + x.join(',') + $('#t-ardisp').value;
    var plo = Math.max(1e3, Math.min.apply(null, comps.map(function (c) { return P.fluids()[c].pt; })) * 0.5), phi = Math.max.apply(null, comps.map(function (c) { return P.fluids()[c].pc; })) * 1.2;
    var NP = 36, pg = []; for (var i = 0; i < NP; i++) pg.push(plo * Math.pow(phi / plo, i / (NP - 1)));
    var res = PDCACHE[key] || { b: [], d: [], l: [], i: 0 };
    PDCACHE[key] = res;
    function finish() {
      var bx = [], by = [], dx = [], dy = [], lx = [], ly = [];
      pg.forEach(function (p, i) {
        if (res.b[i] != null) { bx.push(fromK(res.b[i])); by.push(fromPaA(p)); csv.push(['mixture bubble', res.b[i], p]); }
        if (res.d[i] != null) { dx.push(fromK(res.d[i])); dy.push(fromPaA(p)); csv.push(['mixture dew', res.d[i], p]); }
        if (res.l[i] != null) { lx.push(fromK(res.l[i])); ly.push(fromPaA(p)); csv.push(['mixture freezing', res.l[i], p]); }
      });
      cfg.series = series.concat([{ name: 'This mixture: bubble', x: bx, y: by, color: color(3), width: 2.5 }, { name: 'This mixture: dew', x: dx, y: dy, color: color(4), width: 2.5 },
        { name: 'This mixture: freezing', x: lx, y: ly, color: color(6), width: 2, dash: [6, 3] }]);
      plot($('#t-pdplot'), cfg);
    }
    function step() {
      if (gen !== DGEN) return;
      var t0 = performance.now();
      while (res.i < NP && performance.now() - t0 < 40) {
        var p = pg[res.i];
        var b = P.incipient(x, 'L', 'V', p), d = P.incipient(x, 'V', 'L', p), l = P.incipient(x, 'L', 'S', p), fr = P.incipient(x, 'V', 'S', p);
        var liqOK = b && (!l || l.T < b.T);
        res.b[res.i] = liqOK ? b.T : null; res.d[res.i] = d && (!fr || d.T > fr.T) ? d.T : null; res.l[res.i] = l && liqOK ? l.T : null;
        res.i++;
      }
      if (res.i < NP) { $('#t-pdstatus').textContent = 'Computing the mixture envelope… ' + Math.round(100 * res.i / NP) + '%'; finish(); setTimeout(step, 0); return; }
      $('#t-pdstatus').textContent = 'Envelope of this mixture from the SLV equation of state; near the mixture critical point the bubble and dew curves stop.';
      finish();
    }
    step();
  }
  function drawTX() {
    var gen = ++DGEN, pair = $('#t-pair').value.split('|'), i = C.indexOf(pair[0]), j = C.indexOf(pair[1]), p = S.p;
    var xa = rangeVal('#t-pdP0'), xb = rangeVal('#t-pdP1');
    if (xa == null || xa < 0) xa = 0; if (xb == null || xb > 1) xb = 1; if (!(xb > xa)) { xa = 0; xb = 1; }
    var logx = xa > 0 && xb / xa > 100, N = 41, grid = [];
    for (var k = 0; k < N; k++) grid.push(logx ? xa * Math.pow(xb / xa, k / (N - 1)) : xa + (xb - xa) * k / (N - 1));
    var key = 'tx' + pair.join() + p + grid[0] + grid[N - 1] + logx;
    var res = PDCACHE[key] || { r: [], k: 0 };
    PDCACHE[key] = res;
    var names = [['bub', 'Bubble point (liquid starts to boil)', 3], ['dew', 'Dew point (vapour starts to condense)', 4], ['liq', 'Liquidus (liquid starts to freeze)', 0],
                 ['sol', 'Solidus (solid starts to melt)', 2], ['frost', 'Frost point (vapour deposits solid)', 1], ['subl', 'Solid starts to sublime', 6]];
    function finish(done) {
      var ser = {}; names.forEach(function (n) { ser[n[0]] = { x: [], y: [] }; });
      var csv = [];
      grid.forEach(function (xv, k) {
        var r = res.r[k]; if (!r) return;
        function add(n, T, ok) { var s = ser[n]; s.x.push(xv); s.y.push(ok && T != null ? fromK(T) : NaN); if (ok && T != null) csv.push([n, xv, T]); }
        add('bub', r.bub, r.bub != null && (r.liq == null || r.liq < r.bub));
        add('liq', r.liq, r.liq != null && (r.bub == null || r.liq < r.bub));
        add('dew', r.dew, r.dew != null && (r.frost == null || r.dew > r.frost));
        add('frost', r.frost, r.frost != null && (r.dew == null || r.frost > r.dew));
        add('sol', r.sol, r.sol != null && (r.subl == null || r.sol < r.subl));
        add('subl', r.subl, r.subl != null && (r.sol == null || r.subl < r.sol));
      });
      var series = names.map(function (n) { return { name: n[1], x: ser[n[0]].x, y: ser[n[0]].y, color: color(n[2]), dash: n[0] === 'sol' || n[0] === 'subl' ? [6, 3] : null }; });
      var pts = [];
      var onPair = S.x.every(function (v, q) { return q === i || q === j || v === 0; }) && S.x[i] + S.x[j] > 0;
      if (onPair) pts.push({ x: S.x[j], y: fromK(S.T), label: 'this state', r: 5.5 });
      S.pdcsv = { header: ['curve', 'x_' + pair[1], 'T (K)'], rows: csv };
      plot($('#t-pdplot'), {
        series: series, points: pts, xlab: 'Mole fraction of ' + NAME[pair[1]].toLowerCase() + ' (balance ' + NAME[pair[0]].toLowerCase() + ') at ' + pStr(p),
        ylab: 'Temperature (' + (tUnit() === 'C' ? '°C' : 'K') + ')', logx: logx, xmin: logx ? grid[0] : xa, xmax: xb,
        ymin: rangeVal('#t-pdT0'), ymax: rangeVal('#t-pdT1'), legend: $('#t-pdlegend'), xname: 'x', alwaysLegend: true, empty: 'Computing…'
      });
    }
    function step() {
      if (gen !== DGEN) return;
      var t0 = performance.now();
      while (res.k < N && performance.now() - t0 < 40) {
        var xv = grid[res.k], z = [0, 0, 0]; z[i] = 1 - xv; z[j] = xv;
        var T = function (a, b) { var q = P.incipient(z, a, b, p); return q ? q.T : null; };
        res.r[res.k] = { bub: T('L', 'V'), dew: T('V', 'L'), liq: T('L', 'S'), sol: T('S', 'L'), frost: T('V', 'S'), subl: T('S', 'V') };
        res.k++;
      }
      finish();
      if (res.k < N) { $('#t-pdstatus').textContent = 'Computing… ' + Math.round(100 * res.k / N) + '%'; setTimeout(step, 0); return; }
      $('#t-pdstatus').textContent = 'SLV equation of state (Campestrini et al. 2014) with one solid solution phase; partial immiscibility of the solids is not modelled. Horizontal steps where two curves meet are three-phase points.';
    }
    step();
  }

  /* ---------------------------------------------------------------- wiring */
  var PRESETS = {
    Ar: { x: ['1', '0', '0'], T: 87, P: 1.01325 }, Xe: { x: ['0', '1', '0'], T: 170, P: 2 }, N2: { x: ['0', '0', '1'], T: 77, P: 1.01325 },
    ArN2: { x: ['1', '0', '10e-6'], T: 87, P: 1.01325 }, ArXe: { x: ['1', '100e-6', '0'], T: 87, P: 1.01325 },
    ArN2air: { x: ['0.95', '0', '0.05'], T: 86.5, P: 1.01325 }, GAr: { x: ['1', '0', '0'], T: 293.15, P: 1.01325 }
  };
  function init() {
    var ysel = $('#t-y');
    PROPS.forEach(function (p) { var o = el('option', null, p.lab); o.value = p.k; ysel.appendChild(o); });
    ysel.value = 'Lray';
    var timer = null;
    function later() { clearTimeout(timer); timer = setTimeout(run, 250); }
    ['#t-xAr', '#t-xXe', '#t-xN2', '#t-T', '#t-P', '#t-lam'].forEach(function (s) { $(s).addEventListener('input', later); });
    document.querySelectorAll('input[name="t-basis"]').forEach(function (r) { r.addEventListener('change', run); });
    $('#t-ardisp').addEventListener('change', run);
    $('#t-Tu').addEventListener('change', function () { var v = parseFloat($('#t-T').value); if (isFinite(v)) $('#t-T').value = +(this.value === 'C' ? v - 273.15 : v + 273.15).toFixed(4); $('#t-x0').value = ''; $('#t-x1').value = ''; run(); });
    var lastPu = pUnit();
    $('#t-Pu').addEventListener('change', function () {
      var v = parseFloat($('#t-P').value); if (isFinite(v)) $('#t-P').value = +((v * PU[lastPu] + off(lastPu) - off(this.value)) / PU[this.value]).toPrecision(6);
      ['#t-pdP0', '#t-pdP1'].forEach(function (s) { if (pdMode() === 'pt') $(s).value = ''; });
      lastPu = this.value; $('#t-x0').value = ''; $('#t-x1').value = ''; run();
    });
    $('#t-xax').addEventListener('change', function () {
      $('#t-x0').value = ''; $('#t-x1').value = '';
      if (this.value === 'lam') { if (!propByKey($('#t-y').value).opt) $('#t-y').value = 'Lray'; $('#t-logy').checked = $('#t-y').value === 'Lray'; }
      sweep();
    });
    ['#t-y', '#t-logy', '#t-dop'].forEach(function (s) { $(s).addEventListener('change', function () { if (s === '#t-dop') { $('#t-x0').value = ''; $('#t-x1').value = ''; } sweep(); }); });
    ['#t-x0', '#t-x1'].forEach(function (s) { $(s).addEventListener('change', sweep); });
    document.querySelectorAll('input[name="t-pd"]').forEach(function (r) { r.addEventListener('change', function () { $('#t-pdP0').value = ''; $('#t-pdP1').value = ''; drawDiagram(); }); });
    ['#t-pair', '#t-pdT0', '#t-pdT1', '#t-pdP0', '#t-pdP1'].forEach(function (s) { $(s).addEventListener('change', drawDiagram); });
    document.querySelectorAll('[data-lam]').forEach(function (b) { b.addEventListener('click', function () { $('#t-lam').value = b.getAttribute('data-lam'); run(); }); });
    $('#t-preset').addEventListener('change', function () {
      var q = PRESETS[this.value]; if (!q) return;
      ['Ar', 'Xe', 'N2'].forEach(function (c, i) { $('#t-x' + c).value = q.x[i]; });
      document.querySelector('input[name="t-basis"][value="mole"]').checked = true;
      $('#t-T').value = +fromK(q.T).toFixed(3); $('#t-P').value = +fromPa(q.P * 1e5).toPrecision(6);
      $('#t-lam').value = this.value === 'Xe' ? 175 : this.value === 'N2' || this.value === 'GAr' ? 589.3 : 128;
      $('#t-x0').value = ''; $('#t-x1').value = ''; this.value = ''; run();
    });
    $('#t-bub').addEventListener('click', function () {
      var ps = S.ps; if (!ps) return;
      var T = ps.pure ? ps.Tb : ps.bub && ps.bub.T;
      if (T) { $('#t-T').value = +fromK(T - 1e-4).toFixed(4); run(); }
      else $('#t-status').textContent = 'No boiling point at this pressure.';
    });
    $('#t-sub1').addEventListener('click', function () {
      var ps = S.ps; if (!ps) return;
      var T = ps.pure ? ps.Tb : ps.bub && ps.bub.T;
      if (T) { $('#t-T').value = +fromK(T - 1).toFixed(4); run(); }
    });
    $('#t-csv').addEventListener('click', function () {
      var c = S.curve; if (!c) return;
      download('noble_property_curve.csv', [c.xlab, c.ylab, 'phase'], c.x.map(function (v, i) { return [v, c.y[i], c.ph[i]]; }),
        ['Noble Liquid Properties, dark-matter.ucr.edu/Thermo.html', 'Composition: ' + compStr(S.x), 'Wavelength ' + S.lam + ' nm']);
    });
    $('#t-csv2').addEventListener('click', function () {
      if (!S.table) return;
      download('noble_properties.csv', ['property'].concat(S.cols.map(function (c) { return c.name; }), ['unit']), S.table,
        ['Noble Liquid Properties, dark-matter.ucr.edu/Thermo.html', 'T = ' + S.T + ' K, p = ' + S.p + ' Pa, composition ' + compStr(S.x) + ', wavelength ' + S.lam + ' nm', 'Phase: ' + S.ps.phase]);
    });
    $('#t-csv4').addEventListener('click', function () {
      var o = S.optcurves; if (!o) return;
      var hdr = ['wavelength (nm)'], cols = [];
      ['n', 'vg', 'L'].forEach(function (k) { o.series[k].forEach(function (s) { hdr.push({ n: 'n', vg: 'v_g (cm/ns)', L: 'L_Rayleigh (cm)' }[k] + ': ' + s.name); cols.push(s.y); }); });
      download('noble_optics_vs_wavelength.csv', hdr, o.lam.map(function (l, i) { return [l].concat(cols.map(function (c) { return c[i]; })); }),
        ['Noble Liquid Properties, dark-matter.ucr.edu/Thermo.html', 'Composition: ' + compStr(S.x) + ', T = ' + S.T + ' K, p = ' + S.p + ' Pa']);
    });
    $('#t-csv3').addEventListener('click', function () {
      if (!S.pdcsv) return;
      download('noble_phase_diagram.csv', S.pdcsv.header, S.pdcsv.rows, ['Noble Liquid Properties, dark-matter.ucr.edu/Thermo.html', 'Units: K and Pa']);
    });
    var rt = null;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (S.curve) sweep(); drawDiagram(); opticsPanel(); }, 200); });
    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { sweep(); drawDiagram(); opticsPanel(); });
    run();
  }

  $('#t-status').textContent = 'Loading data…';
  fetch('data/thermo/fluids.json', { cache: 'default' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    P.init(d); $('#t-status').textContent = ''; init();
  }).catch(function (e) { $('#t-phase').innerHTML = '<b class="tp-ph">Could not load data/thermo/fluids.json (' + esc(e.message) + ')</b>'; });
})();
