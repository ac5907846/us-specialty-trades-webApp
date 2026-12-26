(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var data, scene, panel, timer = 0;
  var state = { scene: 0, k: 0 };
  var tip = $('tip');

  function current() { return data.scenes[state.scene]; }

  function showTip(html, cx, cy) {
    if (html === null) { tip.hidden = true; return; }
    tip.innerHTML = html;
    tip.hidden = false;
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var left = cx + 16 + w > window.innerWidth ? cx - 16 - w : cx + 16;
    var top = cy + 16 + h > window.innerHeight ? cy - 16 - h : cy + 16;
    tip.style.left = Math.max(4, left) + 'px';
    tip.style.top = Math.max(4, top) + 'px';
  }

  function classTip(k, i, cx, cy) {
    var d = current(), unit = d.unit === 'firms' ? 'Firms' : 'Enterprises';
    function line(name, m) {
      var total = 0;
      d[m].forEach(function (row) { total += row[k]; });
      return '<tr><td>' + name + '</td><td>' + Fmt.int(d[m][i][k]) + '</td><td>' + Fmt.pctFine(100 * d[m][i][k] / total) + '</td></tr>';
    }
    showTip('<h3>' + d.classes[i].label + ' employees<span>' + d.years[k] + '</span></h3><table>' +
      line('Jobs', 'emp') + line(unit, 'firms') + line('Establishments', 'estabs') + '</table>', cx, cy);
  }

  function setYear(k) {
    state.k = k;
    scene.state.k = k;
    scene.cursor();
    panel.year(scene.shown());
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    $('play').setAttribute('aria-pressed', 'false');
    $('play').textContent = 'Play the years';
  }

  function play() {
    if (timer) { stop(); return; }
    var n = current().years.length;
    $('play').setAttribute('aria-pressed', 'true');
    $('play').textContent = 'Pause';
    scene.state.hoverK = null;
    setYear(state.k >= n - 1 ? 0 : state.k);
    timer = setInterval(function () {
      if (state.k >= n - 1) { stop(); return; }
      setYear(state.k + 1);
    }, 230);
  }

  function setPeriod(key) {
    scene.state.period = key;
    scene.render({ jump: true });
    panel.period(key);
  }

  function choose(i) {
    stop();
    state.scene = i;
    var d = current();
    state.k = d.years.length - 1;
    scene.setData(d);
    scene.state.k = state.k;
    scene.state.hoverK = null;
    scene.state.focus = null;
    scene.state.period = d.default_period;
    panel.setData(d, data.across, scene.colors);
    scene.render({ reveal: true });
    panel.year(state.k);
    panel.period(d.default_period);
    var word = d.unit === 'firms' ? 'firm' : 'enterprise';
    var b = $('view').children;
    b[0].textContent = 'All ' + word + ' sizes';
    b[1].textContent = 'Large ' + word + 's only';
  }

  function segmented(id, field) {
    var box = $(id);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      Array.prototype.forEach.call(box.children, function (c) {
        c.setAttribute('aria-pressed', c === b ? 'true' : 'false');
      });
      scene.state[field] = b.getAttribute('data-v');
      scene.render();
    });
  }

  function start(json) {
    data = json;
    $('loading').remove();
    var select = $('scene');
    data.scenes.forEach(function (d, i) {
      var o = document.createElement('option');
      o.value = i;
      o.textContent = d.name + ', ' + d.years[0] + '-' + d.years[d.years.length - 1];
      select.appendChild(o);
    });
    select.addEventListener('change', function () { choose(+select.value); });

    scene = new Scene($('plot'), {
      hover: function (k, cls, cx, cy) {
        if (timer) return;
        if (k === null) {
          scene.state.hoverK = null;
          scene.state.focus = null;
          showTip(null);
        } else {
          scene.state.hoverK = k;
          scene.state.focus = cls;
          if (cls === null) showTip(null); else classTip(k, cls, cx, cy);
        }
        scene.cursor();
        scene.focus();
        panel.year(scene.shown());
        panel.focus(scene.state.focus);
      },
      pin: function (k) {
        stop();
        setYear(k);
      },
      period: setPeriod
    });
    panel = new Panel($('panel'), {
      period: setPeriod,
      focus: function (i) {
        scene.state.focus = i;
        scene.focus();
      },
      tip: showTip
    });
    choose(0);

    segmented('view', 'view');
    segmented('measure', 'measure');
    $('play').addEventListener('click', play);
    $('plot').addEventListener('keydown', function (e) {
      var n = current().years.length, k = state.k;
      if (e.key === 'ArrowLeft') k--;
      else if (e.key === 'ArrowRight') k++;
      else if (e.key === 'Home') k = 0;
      else if (e.key === 'End') k = n - 1;
      else return;
      e.preventDefault();
      stop();
      scene.state.hoverK = null;
      setYear(Math.max(0, Math.min(n - 1, k)));
    });

    var about = $('about');
    $('about-open').addEventListener('click', function () { about.showModal(); });
    $('about-close').addEventListener('click', function () { about.close(); });
    about.addEventListener('click', function (e) { if (e.target === about) about.close(); });

    var pending = 0;
    new ResizeObserver(function () {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(function () { scene.render({ jump: true }); });
    }).observe($('plot'));
  }

  fetch('data/scene.json')
    .then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then(start)
    .catch(function () {
      $('loading').textContent = 'The data file did not load. Reload the page to try again.';
    });
})();
