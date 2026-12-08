/* Inline SVG line chart: peak / average / 1% low FPS across engine builds.
   Lines only, one gradient each; hollow peak dots are estimates from p90. */
(function () {
  "use strict";

  var SERIES = [
    {
      key: "max", label: "Peak", color: "#c9349b",
      from: "#3b146b", to: "#c9349b", width: 2,
      value: function (row) { return row.max_fps; }
    },
    {
      key: "avg", label: "Avg", color: "#f36a7b",
      from: "#c9349b", to: "#f36a7b", width: 2.6,
      value: function (row) { return row.fps; }
    },
    {
      key: "low", label: "1% low", color: "#ff9b55",
      from: "#7b208f", to: "#ff9b55", width: 2,
      value: function (row) { return row.low1_fps; }
    }
  ];

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function render(el, options) {
    var opts = options || {};
    var P = opts.data || (window.ZeeXPerf ? window.ZeeXPerf.bundled() : window.ZEEX_PERF);
    var rows = (P && P.rows) || [];
    if (!el || !rows.length) return;

    var W = 760;
    var H = opts.height || 300;
    var pad = { l: 42, r: 54, t: 30, b: 46 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var peaks = rows.map(function (row) { return row.max_fps; })
      .filter(function (v) { return typeof v === "number" && isFinite(v); });
    var max = Math.ceil((peaks.length ? Math.max.apply(null, peaks) : 10) / 6) * 6;
    var min = 0;

    function isNum(value) { return typeof value === "number" && isFinite(value); }

    function pathFor(values) {
      var d = "";
      var prev = false;
      values.forEach(function (value, i) {
        if (!isNum(value)) { prev = false; return; }
        d += (prev ? "L" : "M") + x(i).toFixed(1) + "," + y(value).toFixed(1);
        prev = true;
      });
      return d;
    }

    function x(i) {
      return pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
    }
    function y(v) {
      return pad.t + (1 - (v - min) / (max - min)) * ih;
    }

    var ticks = [];
    for (var v = min; v <= max; v += 6) ticks.push(v);

    var grid = ticks.map(function (value) {
      var yy = y(value).toFixed(1);
      return '<line x1="' + pad.l + '" y1="' + yy + '" x2="' + (W - pad.r) + '" y2="' + yy +
        '" stroke="rgba(22,50,74,0.55)" stroke-width="1"/>' +
        '<text x="' + (pad.l - 9) + '" y="' + (Number(yy) + 3.5) +
        '" text-anchor="end" class="chart-tick">' + value + "</text>";
    }).join("");

    var labels = rows.map(function (row, i) {
      return '<text x="' + x(i).toFixed(1) + '" y="' + (H - 17) +
        '" text-anchor="middle" class="chart-tick">' + esc(row.label) + "</text>";
    }).join("");

    var defs = SERIES.map(function (series) {
      return '<linearGradient id="' + opts.gradientId + series.key + '" x1="0" y1="0" x2="1" y2="0">' +
        '<stop offset="0%" stop-color="' + series.from + '"/>' +
        '<stop offset="100%" stop-color="' + series.to + '"/>' +
      "</linearGradient>";
    }).join("");

    var lines = "";
    var dots = "";
    var endLabels = "";

    SERIES.forEach(function (series) {
      var values = rows.map(series.value);
      var path = pathFor(values);

      lines += '<path d="' + path + '" fill="none" stroke="url(#' +
        opts.gradientId + series.key + ')" stroke-width="' + series.width +
        '" stroke-linecap="round" stroke-linejoin="round"/>';

      dots += values.map(function (value, i) {
        if (!isNum(value)) return "";
        var estimated = series.key === "max" && rows[i].max_fps_estimated;
        var note = estimated ? " (estimated)" : "";
        var radius = estimated ? 3.1 : (series.key === "avg" ? 3.2 : 2.4);

        return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(value).toFixed(1) +
          '" r="' + radius + '" fill="' + (estimated ? "none" : series.color) +
          '" stroke="' + (estimated ? series.color : "#04080d") + '" stroke-width="' +
          (estimated ? 1.6 : 1.4) + '">' +
          "<title>" + esc(rows[i].date + " · " + rows[i].name + " · " +
            series.label + " " + value.toFixed(1) + " fps" + note) + "</title></circle>";
      }).join("");

      var lastIndex = values.length - 1;
      while (lastIndex >= 0 && !isNum(values[lastIndex])) lastIndex -= 1;
      if (lastIndex >= 0) {
        endLabels += '<text x="' + (x(lastIndex) + 8).toFixed(1) + '" y="' +
          (y(values[lastIndex]) + 3).toFixed(1) + '" class="chart-label" fill="' +
          series.color + '">' + values[lastIndex].toFixed(1) + "</text>";
      }
    });

    var marker = "";
    if (typeof P.sceneChangedAfter === "number" && P.sceneChangedAfter >= 0 &&
      P.sceneChangedAfter < rows.length - 1) {
      var i0 = P.sceneChangedAfter;
      var mx = ((x(i0) + x(i0 + 1)) / 2).toFixed(1);
      marker = '<line x1="' + mx + '" y1="' + pad.t + '" x2="' + mx + '" y2="' + (pad.t + ih).toFixed(1) +
        '" stroke="rgba(243,106,123,0.45)" stroke-width="1" stroke-dasharray="3 4"/>' +
        '<text x="' + (Number(mx) + 6) + '" y="' + (pad.t - 8) +
        '" class="chart-tick">720p scene</text>';
    }

    var legend = '<div class="chart-legend">' + SERIES.map(function (series) {
      return "<span><i style=\"background:linear-gradient(90deg," + series.from + "," +
        series.to + ")\"></i>" + esc(series.label) + "</span>";
    }).join("") + '<span class="chart-legend-note">hollow = estimated peak</span></div>';

    var gid = opts.gradientId || "perf";

    el.innerHTML = legend +
      '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="FPS per engine build: peak, average and 1% low">' +
        "<defs>" + defs + "</defs>" +
        grid + marker + lines + dots + endLabels + labels +
        '<text x="' + pad.l + '" y="' + (pad.t - 12) + '" class="chart-tick">fps</text>' +
      "</svg>";
  }

  function autoRender() {
    var el = document.getElementById("fpsChart");
    if (!el) return;

    var opts = { height: 280, gradientId: "perfHome" };

    if (window.ZeeXPerf) {
      render(el, Object.assign({}, opts, { data: window.ZeeXPerf.bundled() }));
      window.ZeeXPerf.load().then(function (data) {
        render(el, Object.assign({}, opts, { data: data }));
      });
      return;
    }

    render(el, opts);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoRender);
  } else {
    autoRender();
  }

  window.ZeeXChart = { render: render };
})();
