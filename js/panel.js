(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var OPEN = '#e5601a', MOVED = '#3e63dd', STAYED = '#12a594';

  function sum(rows, k, pick) {
    var t = 0;
    for (var i = 0; i < rows.length; i++) if (!pick || pick(i)) t += rows[i][k];
    return t;
  }

  function trio(lead, tag, unit) {
    return '<p class="lead">' + lead + '</p><div class="trio' + (tag === 't' ? ' small' : '') + '">' +
      '<div><b data-r="' + tag + '-firms"></b><span>of ' + unit + '</span><i><u data-r="' + tag + 'b-firms"></u></i></div>' +
      '<div><b data-r="' + tag + '-estabs"></b><span>of establishments</span><i><u data-r="' + tag + 'b-estabs"></u></i></div>' +
      '<div><b data-r="' + tag + '-emp"></b><span>of jobs</span><i><u data-r="' + tag + 'b-emp"></u></i></div></div>';
  }

  function Panel(host, on) {
    this.host = host;
    this.on = on || {};
  }

  Panel.prototype.setData = function (d, across, colors) {
    this.d = d;
    this.across = across;
    this.colors = colors;
    var Unit = d.unit === 'firms' ? 'Firms' : 'Enterprises';
    var bds = d.periods && d.periods.length;
    var html = '<section class="hero">' +
      '<div class="yearline"><span class="yr" data-r="year"></span><span class="where">' + d.name +
      '<small>' + d.code + ', ' + d.source + '</small></span></div>' +
      trio(Unit + ' with 500 or more employees held', 's', d.unit) +
      trio(Unit + ' with fewer than 20 employees held', 't', d.unit) + '</section>' +
      '<section><h2>By size, <span data-r="year2"></span></h2><table class="sizes"><thead><tr><th>Employees</th><th>' + Unit +
      '</th><th>Jobs</th><th>% of jobs</th></tr></thead><tbody data-r="rows"></tbody></table></section>';
    if (bds) {
      html += '<section><h2>How large firms grew</h2><div class="chips" data-r="chips"></div><div data-r="period"></div></section>' +
        '<section><h2>Among ' + across.n + ' industries</h2>' +
        '<p class="stat"><b>' + across.n_rose + ' of ' + across.n + '</b> saw the large-firm share of jobs rise between ' +
        across.early + ' and ' + across.late + '.</p><div data-r="strip"></div>' +
        '<p class="stat">' + d.name + ' exceeded the change predicted from firm aging by <b>' +
        Fmt.pp(across.focal_above_prediction, 2) + '</b>, the ' + Math.round(across.focal_percentile) + 'th percentile.</p></section>';
    }
    html += '<section><p class="foot">Source: US Census Bureau, ' + d.source + '; author’s calculations.</p></section>';
    this.host.innerHTML = html;
    this.ref = {};
    var self = this;
    Array.prototype.forEach.call(this.host.querySelectorAll('[data-r]'), function (e) {
      self.ref[e.getAttribute('data-r')] = e;
    });
    this.rows();
    if (bds) {
      this.chips();
      this.strip();
    }
  };

  Panel.prototype.rows = function () {
    var d = this.d, self = this, body = this.ref.rows;
    var nLarge = d.classes.filter(function (c) { return c.large; }).length;
    body.innerHTML = '';
    this.cells = [];
    function row(cls, label, swatch) {
      var tr = document.createElement('tr');
      tr.className = cls;
      tr.innerHTML = '<td>' + (swatch ? '<span class="sw" style="background:' + swatch + '"></span>' : '') + label +
        '</td><td></td><td></td><td></td>';
      body.appendChild(tr);
      return tr;
    }
    d.classes.forEach(function (c, i) {
      var tr = row('cls', c.label, self.colors[i]);
      tr.addEventListener('pointerenter', function () { if (self.on.focus) self.on.focus(i); });
      tr.addEventListener('pointerleave', function () { if (self.on.focus) self.on.focus(null); });
      self.cells.push({ tr: tr, pick: function (j) { return j === i; } });
    });
    if (nLarge > 1) {
      this.cells.push({ tr: row('sum', 'Under 500'), pick: function (j) { return !d.classes[j].large; } });
      this.cells.push({ tr: row('sum', '500 or more'), pick: function (j) { return d.classes[j].large; } });
    }
    this.cells.push({ tr: row(nLarge > 1 ? 'all' : 'sum', 'All sizes'), pick: null });
  };

  Panel.prototype.year = function (k) {
    var d = this.d, r = this.ref;
    r.year.textContent = d.years[k];
    r.year2.textContent = d.years[k];
    var big = function (i) { return d.classes[i].large; };
    var tiny = function (i) { return ['0-4', '1-4', '5-9', '10-19'].indexOf(d.classes[i].key) >= 0; };
    ['firms', 'estabs', 'emp'].forEach(function (m) {
      var all = sum(d[m], k), v = 100 * sum(d[m], k, big) / all, w = 100 * sum(d[m], k, tiny) / all;
      r['s-' + m].textContent = Fmt.pct(v);
      r['sb-' + m].style.width = v + '%';
      r['t-' + m].textContent = Fmt.pct(w);
      r['tb-' + m].style.width = w + '%';
    });
    var jobs = sum(d.emp, k);
    this.cells.forEach(function (c) {
      var td = c.tr.children, e = sum(d.emp, k, c.pick);
      td[1].textContent = Fmt.int(sum(d.firms, k, c.pick));
      td[2].textContent = Fmt.int(e);
      td[3].textContent = Fmt.pct(100 * e / jobs);
    });
  };

  Panel.prototype.focus = function (i) {
    this.cells.forEach(function (c, j) {
      c.tr.classList.toggle('on', i !== null && j === i);
    });
  };

  Panel.prototype.chips = function () {
    var self = this, box = this.ref.chips;
    box.innerHTML = '';
    this.d.periods.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.label;
      b.setAttribute('data-key', p.key);
      b.addEventListener('click', function () { if (self.on.period) self.on.period(p.key); });
      box.appendChild(b);
    });
  };

  function split(title, total, parts) {
    var rail = '', key = '';
    parts.forEach(function (p) {
      rail += '<i style="flex:' + Math.max(.001, p.weight) + ';background:' + p.color + '"></i>';
      key += '<span><span class="sw" style="background:' + p.color + '"></span>' + p.name + '</span><em>' +
        (p.count === undefined ? '' : Fmt.int(p.count)) + '</em><em>' + Fmt.pct(p.share) + '</em>';
    });
    return '<div class="split"><div class="cap"><b>' + title + '</b><b>' + Fmt.int(total) + '</b></div><div class="rail">' +
      rail + '</div><div class="key">' + key + '</div></div>';
  }

  Panel.prototype.period = function (key) {
    var d = this.d;
    if (!this.ref.period) return;
    var p = null;
    d.periods.forEach(function (q) { if (q.key === key) p = q; });
    Array.prototype.forEach.call(this.ref.chips.children, function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-key') === key ? 'true' : 'false');
    });
    if (!p) { this.ref.period.innerHTML = ''; return; }
    var html = '<p class="kind"><b>' + p.kind + ', ' + p.label + '.</b> Share of jobs ' + Fmt.pct(p.share_start) + ' to ' +
      Fmt.pct(p.share_end) + '.</p>';
    if (p.share_net_openings !== null) {
      html += split('Establishments added', p.d_estabs, [
        { name: 'Net openings', count: p.net_openings, share: p.share_net_openings, weight: p.net_openings, color: OPEN },
        { name: 'Net inflows of existing establishments', count: p.net_inflow, share: 100 - p.share_net_openings, weight: p.net_inflow, color: MOVED }
      ]);
    } else {
      html += '<div class="rows"><span>Change in establishments</span><em>' + Fmt.int(p.d_estabs) + '</em>' +
        '<span>Net openings</span><em>' + Fmt.int(p.net_openings) + '</em>' +
        '<span>Net inflows of existing establishments</span><em>' + Fmt.int(p.net_inflow) + '</em></div>';
    }
    if (p.jobs) {
      html += split('Jobs added', p.d_emp, [
        { name: 'Net job creation from openings', share: p.jobs.openings, weight: p.jobs.openings, color: OPEN },
        { name: 'Continuing establishments', share: p.jobs.continuing, weight: p.jobs.continuing, color: STAYED },
        { name: 'Reclassified existing jobs', share: p.jobs.reclassified, weight: p.jobs.reclassified, color: MOVED }
      ]);
    } else {
      html += '<div class="rows"><span>Change in jobs at large firms</span><em>' + Fmt.int(p.d_emp) + '</em></div>';
    }
    if (p.benchmarks) {
      var all = [{ name: d.name, share: p.share_net_openings, me: true }].concat(p.benchmarks);
      var top = Math.max.apply(null, all.map(function (b) { return b.share; }));
      html += '<p class="sub">Net openings as a share of the establishments added</p><div class="bench">';
      all.forEach(function (b) {
        html += '<span>' + b.name + '</span><i><u' + (b.me ? ' class="me"' : '') + ' style="width:' + (100 * b.share / top) +
          '%"></u></i><em>' + Fmt.pct(b.share) + '</em>';
      });
      html += '</div>';
    }
    this.ref.period.innerHTML = html;
  };

  /* one line: every industry a tick at its change in the large-firm share of jobs */
  Panel.prototype.strip = function () {
    var a = this.across, self = this, box = this.ref.strip;
    var W = 352, H = 58, pad = 6, y0 = 22, y1 = 38;
    var lo = a.industries[0].change, hi = a.industries[a.industries.length - 1].change;
    function x(v) { return pad + (W - 2 * pad) * (v - lo) / (hi - lo); }
    function el(name, attrs, text) {
      var e = document.createElementNS(NS, name);
      for (var k in attrs) e.setAttribute(k, attrs[k]);
      if (text !== undefined) e.textContent = text;
      svg.appendChild(e);
      return e;
    }
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'strip');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Change in the large-firm share of jobs in each of ' + a.n + ' industries, percentage points');
    a.industries.forEach(function (ind) {
      if (ind.code === a.focal_code) return;
      el('line', { 'class': 't' + (ind.change > 0 ? ' up' : ''), x1: x(ind.change), x2: x(ind.change), y1: y0, y2: y1 });
    });
    el('line', { 'class': 'zero', x1: x(0), x2: x(0), y1: y0 - 3, y2: y1 + 3 });
    el('text', { x: x(0), y: H - 4, 'text-anchor': 'middle' }, '0');
    el('text', { x: pad, y: H - 4 }, Fmt.pp(lo, 0));
    el('text', { x: W - pad, y: H - 4, 'text-anchor': 'end' }, Fmt.pp(hi, 0));
    var fx = x(a.focal_change);
    el('line', { 'class': 'me', x1: fx, x2: fx, y1: y0 - 6, y2: y1 + 3 });
    el('text', { 'class': 'name', x: Math.min(W - pad, fx + 110), y: 10, 'text-anchor': 'end' }, this.d.name + ', ' + Fmt.pp(a.focal_change));
    var hit = el('rect', { 'class': 'hit', x: 0, y: y0 - 8, width: W, height: y1 - y0 + 16 });
    hit.addEventListener('pointermove', function (e) {
      var r = svg.getBoundingClientRect();
      var v = lo + (hi - lo) * ((e.clientX - r.left) / r.width * W - pad) / (W - 2 * pad);
      var best = a.industries[0];
      a.industries.forEach(function (ind) {
        if (Math.abs(ind.change - v) < Math.abs(best.change - v)) best = ind;
      });
      if (self.on.tip) self.on.tip('<h3>' + best.name + '</h3><table><tr><td>Change in the large-firm share of jobs</td><td>' +
        Fmt.pp(best.change) + '</td></tr></table>', e.clientX, e.clientY);
    });
    hit.addEventListener('pointerleave', function () { if (self.on.tip) self.on.tip(null); });
    box.innerHTML = '';
    box.appendChild(svg);
  };

  global.Panel = Panel;
})(window);
