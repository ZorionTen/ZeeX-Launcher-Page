/* Inline SVG line chart: FPS per engine build, GTA VI gradient area. */
(function () {
  "use strict";

  var P = window.ZEEX_PERF || { rows: [] };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function render(el, options) {
    var rows = P.rows || [];
    if (!el || !rows.length) return;

    var opts = options || {};
    var W = 760;
    var H = opts.height || 300;
    var pad = { l: 42, r: 26, t: 34, b: 46 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = rows.map(function (row) { return row.fps; });
    var min = Math.floor(Math.min.apply(null, values)) - 1;
    var max = Math.ceil(Math.max.apply(null, values)) + 1;

    function x(i) {
      return pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
    }
    function y(v) {
      return pad.t + (1 - (v - min) / (max - min)) * ih;
    }

    var line = rows.map(function (row, i) {
      return (i ? "L" : "M") + x(i).toFixed(1) + "," + y(row.fps).toFixed(1);
    }).join(" ");

    var baseline = (pad.t + ih).toFixed(1);
    var area = line + " L" + x(rows.length - 1).toFixed(1) + "," + baseline +
      " L" + x(0).toFixed(1) + "," + baseline + " Z";

    var ticks = [];
    var steps = 4;
    for (var t = 0; t <= steps; t += 1) {
      ticks.push(min + ((max - min) / steps) * t);
    }

    var grid = ticks.map(function (v) {
      var yy = y(v).toFixed(1);
      return '<line x1="' + pad.l + '" y1="' + yy + '" x2="' + (W - pad.r) + '" y2="' + yy +
        '" stroke="rgba(22,50,74,0.6)" stroke-width="1"/>' +
        '<text x="' + (pad.l - 9) + '" y="' + (Number(yy) + 3.5) + '" text-anchor="end" class="chart-tick">' +
        Math.round(v) + "</text>";
    }).join("");

    var labels = rows.map(function (row, i) {
      return '<text x="' + x(i).toFixed(1) + '" y="' + (H - 17) +
        '" text-anchor="middle" class="chart-tick">' + esc(row.label) + "</text>";
    }).join("");

    var dots = rows.map(function (row, i) {
      return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(row.fps).toFixed(1) +
        '" r="3.6" fill="#ff9d4d" stroke="#04080d" stroke-width="1.5">' +
        "<title>" + esc(row.date + " · " + row.name + " · " + row.fps + " fps") + "</title></circle>";
    }).join("");

    var marker = "";
    if (opts.sceneMarker && typeof P.sceneChangedAfter === "number") {
      var i0 = P.sceneChangedAfter;
      var mx = ((x(i0) + x(i0 + 1)) / 2).toFixed(1);
      marker = '<line x1="' + mx + '" y1="' + pad.t + '" x2="' + mx + '" y2="' + baseline +
        '" stroke="rgba(255,157,77,0.45)" stroke-width="1" stroke-dasharray="3 4"/>' +
        '<text x="' + (Number(mx) + 6) + '" y="' + (pad.t - 8) +
        '" class="chart-tick warm">720p scene</text>';
    }

    var last = rows[rows.length - 1];
    var lastLabel = '<text x="' + x(rows.length - 1).toFixed(1) + '" y="' +
      (y(last.fps) - 12).toFixed(1) + '" text-anchor="middle" class="chart-last">' +
      last.fps.toFixed(1) + " fps</text>";

    var gid = opts.gradientId || "perfArea";
    var lid = gid + "Line";

    el.innerHTML =
      '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Frame rate per engine build, ' +
        esc(values[0] + " to " + last.fps + " fps") + '">' +
        "<defs>" +
          '<linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#ff3d81" stop-opacity="0.42"/>' +
            '<stop offset="55%" stop-color="#ff6a5e" stop-opacity="0.16"/>' +
            '<stop offset="100%" stop-color="#ff9d4d" stop-opacity="0"/>' +
          "</linearGradient>" +
          '<linearGradient id="' + lid + '" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0%" stop-color="#ff3d81"/>' +
            '<stop offset="100%" stop-color="#ff9d4d"/>' +
          "</linearGradient>" +
        "</defs>" +
        grid + marker +
        '<path d="' + area + '" fill="url(#' + gid + ')"/>' +
        '<path d="' + line + '" fill="none" stroke="url(#' + lid + ')" stroke-width="2.4" ' +
          'stroke-linecap="round" stroke-linejoin="round"/>' +
        dots + lastLabel + labels +
        '<text x="' + pad.l + '" y="' + (pad.t - 14) + '" class="chart-tick">fps</text>' +
      "</svg>";
  }

  function autoRender() {
    var el = document.getElementById("fpsChart");
    if (el) render(el, { height: 280, gradientId: "perfAreaHome" });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoRender);
  } else {
    autoRender();
  }

  window.ZeeXChart = { render: render };
})();
