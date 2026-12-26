(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var SMALL = ['#f6f2ea', '#ece6d9', '#e1d9c8', '#d4cab5', '#c5b9a0'];
  var LARGE = ['#93a8f2', '#7590ea', '#5676de', '#3a5bc7', '#1f2d5c'];
  var BAND = 30;
  var HALVES = ['emp', 'firms'];

  function node(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function niceStep(raw) {
    var p = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }

  function niceDomain(peak) {
    var step = niceStep(peak / 5);
    return { max: Math.ceil(peak / step - 1e-9) * step, step: step };
  }

  function palette(classes) {
    var small = classes.filter(function (c) { return !c.large; }).length;
    var large = classes.length - small;
    var s = 0, l = 0;
    return classes.map(function (c) {
      if (c.large) return large === 1 ? LARGE[3] : LARGE[Math.round(l++ * (LARGE.length - 1) / Math.max(1, large - 1))];
      return SMALL[Math.round(s++ * (SMALL.length - 1) / Math.max(1, small - 1))];
    });
  }

  function ease(t) {
    return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function Scene(host, on) {
    this.host = host;
    this.on = on || {};
    this.svg = node('svg', { 'class': 'scene', 'aria-hidden': 'true' }, host);
    this.state = { view: 'all', measure: 'count', k: 0, hoverK: null, period: null, focus: null };
    this.data = null;
    this.shape = null;
    this.raf = 0;
    this.still = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var self = this;
    this.svg.addEventListener('pointermove', function (e) { self.pointer(e, false); });
    this.svg.addEventListener('pointerdown', function (e) { self.pointer(e, true); });
    this.svg.addEventListener('pointerleave', function () {
      if (self.on.hover) self.on.hover(null, null, null, null);
    });
  }

  Scene.colors = palette;

  Scene.prototype.setData = function (data) {
    this.data = data;
    this.colors = palette(data.classes);
    this.segments = [[0, data.years.length - 1]];
    if (data.seam) {
      var cut = data.years.indexOf(data.seam.year);
      this.segments = [[0, cut - 1], [cut, data.years.length - 1]];
    }
    this.shape = null;
  };

  Scene.prototype.target = function () {
    var d = this.data, s = this.state, n = d.years.length, out = {};
    var share = s.measure === 'share';
    HALVES.forEach(function (m) {
      var rows = d[m], total = [], big = [], k, i, peak = 0;
      for (k = 0; k < n; k++) {
        var t = 0, b = 0;
        for (i = 0; i < rows.length; i++) {
          t += rows[i][k];
          if (d.classes[i].large) b += rows[i][k];
        }
        total.push(t);
        big.push(b);
        var v = s.view === 'large' ? b : t;
        if (share) v = 100 * v / t;
        if (v > peak) peak = v;
      }
      var dom = share && s.view === 'all' ? { max: 100, step: m === 'emp' ? 25 : 50 } : niceDomain(peak * 1.04);
      var y0 = [], y1 = [];
      for (i = 0; i < rows.length; i++) {
        y0.push(new Array(n));
        y1.push(new Array(n));
      }
      for (k = 0; k < n; k++) {
        var cum = 0;
        for (i = rows.length - 1; i >= 0; i--) {
          var val = share ? 100 * rows[i][k] / total[k] : rows[i][k];
          y0[i][k] = Math.min(1.3, cum / dom.max);
          cum += val;
          y1[i][k] = Math.min(1.3, cum / dom.max);
        }
      }
      out[m] = { y0: y0, y1: y1, dom: dom, total: total, big: big };
    });
    return out;
  };

  Scene.prototype.measureBox = function () {
    var r = this.host.getBoundingClientRect();
    var W = Math.max(420, r.width), Ht = Math.max(360, r.height);
    var narrow = W < 720;
    var left = 50, right = W - (narrow ? 104 : 150), top = 44, bottom = Ht - 14;
    var room = bottom - top - BAND;
    var Hm = { emp: Math.round(room * .62), firms: room - Math.round(room * .62) };
    var H = Hm.emp;
    var n = this.data.years.length;
    this.geo = {
      W: W, Ht: Ht, left: left, right: right, top: top, bottom: bottom, H: H, Hm: Hm,
      topBase: top + H, botBase: top + H + BAND, mid: top + H + BAND / 2, narrow: narrow,
      x: function (k) { return left + (right - left) * k / (n - 1); }
    };
    this.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Ht);
  };

  Scene.prototype.py = function (m, f) {
    var g = this.geo;
    return m === 'emp' ? g.topBase - f * g.Hm.emp : g.botBase + f * g.Hm.firms;
  };

  /* full rebuild: geometry, static layers, then the areas */
  Scene.prototype.render = function (opts) {
    if (!this.data) return;
    opts = opts || {};
    cancelAnimationFrame(this.raf);
    this.measureBox();
    var goal = this.target();
    var from = this.shape;
    this.goal = goal;
    this.build();
    var self = this;
    if (!from || opts.jump || this.still || from.emp.y0.length !== goal.emp.y0.length || from.emp.y0[0].length !== goal.emp.y0[0].length) {
      this.shape = goal;
      this.paint();
      this.labels();
      if (opts.reveal && !this.still) this.reveal();
      return;
    }
    this.labelLayer.style.opacity = 0;
    var t0 = null;
    function mix(a, b, t) {
      return a.map(function (row, i) {
        return row.map(function (v, k) { return v + (b[i][k] - v) * t; });
      });
    }
    function step(now) {
      if (t0 === null) t0 = now;
      var t = Math.min(1, (now - t0) / 520), e = ease(t);
      self.shape = {
        emp: { y0: mix(from.emp.y0, goal.emp.y0, e), y1: mix(from.emp.y1, goal.emp.y1, e) },
        firms: { y0: mix(from.firms.y0, goal.firms.y0, e), y1: mix(from.firms.y1, goal.firms.y1, e) }
      };
      self.paint();
      if (t < 1) {
        self.raf = requestAnimationFrame(step);
      } else {
        self.shape = goal;
        self.paint();
        self.labels();
      }
    }
    this.raf = requestAnimationFrame(step);
  };

  Scene.prototype.reveal = function () {
    var g = this.geo, self = this, t0 = null, full = g.right - g.left + 4;
    function step(now) {
      if (t0 === null) t0 = now;
      var t = Math.min(1, (now - t0) / 1100);
      var w = full * ease(t);
      self.clipRects.forEach(function (r) { r.setAttribute('width', w); });
      self.labelLayer.style.opacity = t < 1 ? 0 : 1;
      if (t < 1) self.raf = requestAnimationFrame(step);
    }
    this.clipRects.forEach(function (r) { r.setAttribute('width', 0); });
    this.raf = requestAnimationFrame(step);
  };

  Scene.prototype.build = function () {
    var svg = this.svg, g = this.geo, d = this.data, s = this.state, self = this, k, i;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var share = s.measure === 'share';
    var defs = node('defs', {}, svg);
    this.clipRects = [];
    this.paths = {};
    this.edges = {};
    HALVES.forEach(function (m) {
      var up = m === 'emp';
      var cp = node('clipPath', { id: 'clip-' + m }, defs);
      self.clipRects.push(node('rect', {
        x: g.left - 2, y: up ? g.top : g.botBase, width: g.right - g.left + 4, height: g.Hm[m]
      }, cp));
      var back = node('g', {}, svg);
      var bd = self.goal[m].dom;
      for (var bv = bd.step; bv <= bd.max + 1e-9; bv += bd.step) {
        var by = self.py(m, bv / bd.max);
        node('line', { 'class': 'grid', x1: g.left, x2: g.right, y1: by, y2: by }, back);
      }
      var layer = node('g', { 'clip-path': 'url(#clip-' + m + ')' }, svg);
      self.paths[m] = d.classes.map(function (c, idx) {
        return node('path', { 'class': 'band', fill: self.colors[idx] }, layer);
      });
      var dom = self.goal[m].dom;
      for (var v = dom.step; v < dom.max - 1e-9; v += dom.step) {
        var y = self.py(m, v / dom.max);
        node('line', { 'class': 'guide', x1: g.left, x2: g.right, y1: y, y2: y }, layer);
      }
      self.edges[m] = node('path', { 'class': 'edge' }, layer);
    });

    /* value axes */
    HALVES.forEach(function (m) {
      var dom = self.goal[m].dom;
      for (var v = 0; v <= dom.max + 1e-9; v += dom.step) {
        var y = self.py(m, v / dom.max);
        var t = node('text', { 'class': 'tick', x: g.left - 8, y: y + 4, 'text-anchor': 'end' }, svg);
        t.textContent = Fmt.tick(v, dom.step, share);
        node('line', { x1: g.left - 4, x2: g.left, y1: y, y2: y, stroke: '#cfceca' }, svg);
      }
    });

    /* seam of the SUSB series */
    if (d.seam) {
      var cut = d.years.indexOf(d.seam.year);
      var sx = (g.x(cut - 1) + g.x(cut)) / 2;
      var st = node('text', { 'class': 'note', x: sx, y: g.top - 12 }, svg);
      st.textContent = d.seam.label;
      node('path', { 'class': 'leader', d: 'M' + sx + ' ' + (g.top - 7) + 'V' + (g.top + 6) }, svg);
    }

    /* the selected period: bounds through both halves, a bracket and one line of text */
    var period = this.period();
    if (period && period.on_axis) {
      var xa = g.x(d.years.indexOf(period.start)), xb = g.x(d.years.indexOf(period.end));
      [xa, xb].forEach(function (x) {
        node('line', { 'class': 'bound', x1: x, x2: x, y1: g.top, y2: g.topBase }, svg);
        node('line', { 'class': 'bound', x1: x, x2: x, y1: g.botBase, y2: g.bottom }, svg);
      });
      node('path', { 'class': 'bracket', d: 'M' + xa + ' ' + (g.top - 2) + 'v-5H' + xb + 'v5' }, svg);
      var note = node('text', { 'class': 'note', y: g.top - 13 }, svg);
      note.textContent = period.label + ' ' + period.kind.toLowerCase() + ': large firms’ share of jobs ' +
        Fmt.pct(period.share_start) + ' to ' + Fmt.pct(period.share_end);
      var half = note.getComputedTextLength() / 2;
      note.setAttribute('x', Math.max(g.left + half, Math.min(g.right - half, (xa + xb) / 2)));
    }

    /* time line between the halves */
    var first = d.years[0], last = d.years[d.years.length - 1];
    for (k = 0; k < d.years.length; k++) {
      var yr = d.years[k], x = g.x(k);
      var major = yr % 5 === 0;
      node('line', { x1: x, x2: x, y1: g.topBase, y2: g.topBase + (major ? 5 : 3), stroke: '#cfceca' }, svg);
      node('line', { x1: x, x2: x, y1: g.botBase, y2: g.botBase - (major ? 5 : 3), stroke: '#cfceca' }, svg);
      var edge = yr === first || yr === last;
      var clash = !edge && (yr - first < 3 || last - yr < 3);
      if ((major && !clash) || edge) {
        var yt = node('text', { 'class': 'year', x: x, y: g.mid + 4 }, svg);
        yt.textContent = yr;
      }
    }
    (d.periods || []).forEach(function (p) {
      if (!p.on_axis) return;
      var a = g.x(d.years.indexOf(p.start)), b = g.x(d.years.indexOf(p.end));
      node('rect', { 'class': 'seg-bar' + (period && p.key === period.key ? ' on' : ''), x: a + 1, y: g.botBase - 3.500, width: b - a - 2, height: 3 }, svg);
    });

    /* titles of the halves */
    var unit = d.unit === 'firms' ? 'firms' : 'enterprises';
    var tt = node('text', { 'class': 'halftitle', x: g.left + 10, y: g.top + 20 }, svg);
    tt.textContent = (share ? 'Share of jobs' : 'Jobs') + ', by ' + (d.unit === 'firms' ? 'firm' : 'enterprise') + ' size';
    var bt = node('text', { 'class': 'halftitle', x: g.left + 10, y: g.bottom - 10 }, svg);
    bt.textContent = (share ? 'Share of ' + unit : unit.charAt(0).toUpperCase() + unit.slice(1)) + ', by size';

    this.labelLayer = node('g', { 'class': 'labels' }, svg);
    this.cursorLayer = node('g', { 'pointer-events': 'none' }, svg);

    /* hit areas of the periods, above everything */
    (d.periods || []).forEach(function (p) {
      if (!p.on_axis) return;
      var a = g.x(d.years.indexOf(p.start)), b = g.x(d.years.indexOf(p.end));
      var hit = node('rect', { 'class': 'seg-hit', x: a, y: g.botBase - 9, width: b - a, height: 10 }, svg);
      var title = node('title', {}, hit);
      title.textContent = p.label + ' ' + p.kind.toLowerCase();
      hit.addEventListener('pointerdown', function (e) {
        e.stopPropagation();
        if (self.on.period) self.on.period(p.key);
      });
    });
  };

  Scene.prototype.period = function () {
    var d = this.data, key = this.state.period;
    if (!key || !d.periods) return null;
    for (var i = 0; i < d.periods.length; i++) if (d.periods[i].key === key) return d.periods[i];
    return null;
  };

  Scene.prototype.paint = function () {
    var g = this.geo, sh = this.shape, d = this.data, self = this;
    HALVES.forEach(function (m) {
      var firstLarge = -1;
      for (var i = 0; i < d.classes.length; i++) {
        if (d.classes[i].large && firstLarge < 0) firstLarge = i;
        var path = '';
        self.segments.forEach(function (seg) {
          var k;
          for (k = seg[0]; k <= seg[1]; k++) {
            path += (k === seg[0] ? 'M' : 'L') + g.x(k).toFixed(1) + ' ' + self.py(m, sh[m].y1[i][k]).toFixed(2);
          }
          for (k = seg[1]; k >= seg[0]; k--) {
            path += 'L' + g.x(k).toFixed(1) + ' ' + self.py(m, sh[m].y0[i][k]).toFixed(2);
          }
          path += 'Z';
        });
        self.paths[m][i].setAttribute('d', path);
      }
      var edge = '';
      self.segments.forEach(function (seg) {
        for (var k = seg[0]; k <= seg[1]; k++) {
          edge += (k === seg[0] ? 'M' : 'L') + g.x(k).toFixed(1) + ' ' + self.py(m, sh[m].y1[firstLarge][k]).toFixed(2);
        }
      });
      self.edges[m].setAttribute('d', edge);
    });
    this.cursor();
    this.focus();
  };

  /* names of the size classes at the right edge, with curved leaders */
  Scene.prototype.labels = function () {
    var g = this.geo, d = this.data, sh = this.goal, self = this, layer = this.labelLayer;
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    var last = d.years.length - 1, gap = 14;
    var head = node('text', { 'class': 'labhead', x: g.right + 16, y: g.top - 12 }, layer);
    head.textContent = g.narrow ? 'Employees' : 'Size, employees';
    HALVES.forEach(function (m) {
      var items = [], bigLo = null, bigHi = null, nBig = 0;
      d.classes.forEach(function (c, i) {
        var a = sh[m].y0[i][last], b = sh[m].y1[i][last];
        if (c.large) {
          nBig++;
          bigLo = bigLo === null ? a : Math.min(bigLo, a);
          bigHi = bigHi === null ? b : Math.max(bigHi, b);
        }
        if (a >= 1 || (self.state.view === 'large' && !c.large)) return;
        items.push({ large: c.large, text: c.label, f: (a + Math.min(1, b)) / 2 });
      });
      if (nBig > 1 && (bigHi - bigLo) * g.Hm[m] < nBig * 8) {
        items = items.filter(function (it) { return !it.large; });
        items.push({ large: true, text: '500 or more', f: (bigLo + bigHi) / 2 });
      }
      items.forEach(function (it) { it.y = self.py(m, it.f); });
      items.sort(function (p, q) { return p.y - q.y; });
      var lo = (m === 'emp' ? g.top : g.botBase) + 6, hi = (m === 'emp' ? g.topBase : g.bottom) - 4;
      items.forEach(function (it, idx) {
        it.ly = Math.max(it.y, idx ? items[idx - 1].ly + gap : lo);
      });
      for (var j = items.length - 1; j >= 0; j--) {
        var cap = j === items.length - 1 ? hi : items[j + 1].ly - gap;
        if (items[j].ly > cap) items[j].ly = cap;
      }
      items.forEach(function (it) {
        var x0 = g.right + 3, x1 = g.right + 13;
        node('path', {
          'class': 'leader',
          d: 'M' + x0 + ' ' + it.y.toFixed(1) + 'C' + (x0 + 6) + ' ' + it.y.toFixed(1) + ' ' + (x1 - 6) + ' ' + it.ly.toFixed(1) + ' ' + x1 + ' ' + it.ly.toFixed(1)
        }, layer);
        var t = node('text', { 'class': 'lab', x: g.right + 16, y: it.ly + 4 }, layer);
        t.textContent = it.text;
      });
    });
    layer.style.opacity = 1;
  };

  Scene.prototype.shown = function () {
    return this.state.hoverK === null ? this.state.k : this.state.hoverK;
  };

  Scene.prototype.cursor = function () {
    var layer = this.cursorLayer;
    if (!layer || !this.shape) return;
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    var g = this.geo, d = this.data, s = this.state, self = this;
    var k = this.shown(), x = g.x(k), share = s.measure === 'share';
    node('line', { 'class': 'cursor-line', x1: x, x2: x, y1: g.top, y2: g.topBase }, layer);
    node('line', { 'class': 'cursor-line', x1: x, x2: x, y1: g.botBase, y2: g.bottom }, layer);
    if (s.hoverK !== null && s.hoverK !== s.k) {
      var px = g.x(s.k);
      node('path', { 'class': 'pin', d: 'M' + (px - 4) + ' ' + (g.topBase + 1) + 'h8l-4 6z' }, layer);
    }
    node('rect', { 'class': 'pill', x: x - 21, y: g.mid - 10, width: 42, height: 20, rx: 10 }, layer);
    var pt = node('text', { 'class': 'pill-text', x: x, y: g.mid + 4 }, layer);
    pt.textContent = d.years[k];

    var firstLarge = 0;
    while (!d.classes[firstLarge].large) firstLarge++;
    var unit = d.unit === 'firms' ? 'firms' : 'enterprises';
    var words = {
      emp: share ? Fmt.pct(100 * this.goal.emp.big[k] / this.goal.emp.total[k]) + ' of jobs in large ' + unit
        : Fmt.int(this.goal.emp.big[k]) + ' jobs in large ' + unit,
      firms: share ? Fmt.pct(100 * this.goal.firms.big[k] / this.goal.firms.total[k]) + ' of ' + unit + ' are large'
        : Fmt.int(this.goal.firms.big[k]) + ' large ' + unit
    };
    HALVES.forEach(function (m) {
      var f = Math.min(1, self.shape[m].y1[firstLarge][k]);
      var y = self.py(m, f);
      node('circle', { 'class': 'dot', cx: x, cy: y, r: 3.500 }, layer);
      var t = node('text', { 'class': 'tag-text' }, layer);
      t.textContent = words[m];
      var w = t.getComputedTextLength() + 14;
      var left = x + 10 + w > g.right ? x - 10 - w : x + 10;
      var ty = m === 'emp' ? Math.max(g.top + 34, y - 24) : Math.min(g.bottom - 44, Math.max(g.botBase + 10, y + 8));
      var bg = node('rect', { 'class': 'tag-bg', x: left, y: ty, width: w, height: 20, rx: 3 }, layer);
      layer.insertBefore(bg, t);
      t.setAttribute('x', left + 7);
      t.setAttribute('y', ty + 14);
    });
  };

  Scene.prototype.focus = function () {
    var f = this.state.focus, self = this, d = this.data;
    var zoom = this.state.view === 'large';
    HALVES.forEach(function (m) {
      self.paths[m].forEach(function (p, i) {
        p.style.opacity = zoom && !d.classes[i].large ? 0 : f === null || f === i ? 1 : .4;
      });
    });
  };

  Scene.prototype.pointer = function (e, down) {
    if (!this.data || !this.shape) return;
    var g = this.geo, d = this.data;
    var r = this.svg.getBoundingClientRect();
    var x = (e.clientX - r.left) * g.W / r.width, y = (e.clientY - r.top) * g.Ht / r.height;
    if (x < g.left - 12 || x > g.right + 12 || y < g.top - 4 || y > g.bottom + 4) {
      if (!down && this.on.hover) this.on.hover(null, null, null, null);
      return;
    }
    var n = d.years.length;
    var k = Math.max(0, Math.min(n - 1, Math.round((x - g.left) / (g.right - g.left) * (n - 1))));
    var m = y <= g.topBase ? 'emp' : y >= g.botBase ? 'firms' : null, cls = null;
    if (m) {
      var f = m === 'emp' ? (g.topBase - y) / g.Hm.emp : (y - g.botBase) / g.Hm.firms;
      for (var i = 0; i < d.classes.length; i++) {
        if (this.state.view === 'large' && !d.classes[i].large) continue;
        if (f >= this.shape[m].y0[i][k] && f < this.shape[m].y1[i][k]) { cls = i; break; }
      }
    }
    if (down) {
      if (this.on.pin) this.on.pin(k);
    } else if (this.on.hover) {
      this.on.hover(k, cls, e.clientX, e.clientY);
    }
  };

  global.Scene = Scene;
})(window);
