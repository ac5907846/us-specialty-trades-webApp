(function (global) {
  'use strict';

  function strip(s) {
    return s.replace(/^(-?)0\./, '$1.');
  }

  var Fmt = {
    int: function (n) {
      var s = Math.abs(Math.round(n)).toLocaleString('en-US');
      return (n < 0 ? '-' : '') + s;
    },
    pct: function (v, d) {
      return strip(v.toFixed(d === undefined ? 1 : d)) + '%';
    },
    pctFine: function (v) {
      return Fmt.pct(v, Math.abs(v) < .95 ? 2 : 1);
    },
    pp: function (v, d) {
      return strip(v.toFixed(d === undefined ? 1 : d)) + ' pp';
    },
    compact: function (v) {
      var a = Math.abs(v);
      if (a >= 1e6) return strip((v / 1e6).toFixed(a % 1e6 === 0 ? 0 : 1)) + 'M';
      if (a >= 1e3) return strip((v / 1e3).toFixed(a % 1e3 === 0 ? 0 : 1)) + 'k';
      return Fmt.int(v);
    },
    tick: function (v, step, share) {
      if (!share) return Fmt.compact(v);
      var d = step >= 1 ? 0 : step >= .1 ? 1 : 2;
      return v === 0 ? '0%' : Fmt.pct(v, d);
    }
  };

  global.Fmt = Fmt;
})(window);
