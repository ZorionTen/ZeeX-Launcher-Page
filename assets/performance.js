/* Performance page: stats, measurement table, change list, chart. */
(function () {
  "use strict";

  var P = window.ZEEX_PERF;
  if (!P || !P.rows || !P.rows.length) return;

  var first = P.rows[0];
  var last = P.rows[P.rows.length - 1];

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function shortDate(value) {
    var d = new Date(value + "T00:00:00Z");
    if (isNaN(d.getTime())) return value;
    return d.getUTCDate() + " Dec";
  }

  function delta(a, b) {
    var value = ((b - a) / a) * 100;
    var sign = value > 0 ? "+" : "−";
    return sign + Math.abs(value).toFixed(1) + "%";
  }

  function one(n, digits) {
    return Number(n).toFixed(digits == null ? 1 : digits);
  }

  function setStat(id, value, note) {
    var valueEl = document.getElementById(id);
    var noteEl = document.getElementById(id + "Note");
    if (valueEl) valueEl.textContent = value;
    if (noteEl) noteEl.textContent = note;
  }

  function stats() {
    setStat("statFps", delta(first.fps, last.fps), one(first.fps) + " → " + one(last.fps) + " fps");
    setStat("statFrame", delta(first.median_ms, last.median_ms),
      one(first.median_ms) + " → " + one(last.median_ms) + " ms");
    setStat("statCopies", delta(first.copies_ms, last.copies_ms),
      one(first.copies_ms) + " → " + one(last.copies_ms) + " ms");
    setStat("statP99", delta(first.p99_ms, last.p99_ms),
      Math.round(first.p99_ms) + " → " + one(last.p99_ms) + " ms");
  }

  function table() {
    var body = document.getElementById("perfRows");
    if (!body) return;

    body.innerHTML = P.rows.map(function (row, index) {
      var warm = index > P.sceneChangedAfter ? ' class="warm-row"' : "";
      return "<tr" + warm + ">" +
        "<td>" + esc(shortDate(row.date)) + "</td>" +
        "<td>" + esc(row.name) + "</td>" +
        "<td class=\"num\">" + one(row.fps) + "</td>" +
        "<td class=\"num\">" + one(row.median_ms) + "</td>" +
        "<td class=\"num\">" + one(row.p90_ms) + "</td>" +
        "<td class=\"num\">" + one(row.p99_ms) + "</td>" +
        "<td class=\"num\">" + one(row.copies_ms) + "</td>" +
        "<td class=\"num\">" + row.draws + "</td>" +
      "</tr>";
    }).join("");
  }

  function changes() {
    var mount = document.getElementById("changeList");
    if (!mount) return;

    mount.innerHTML = P.changes.map(function (item) {
      return '<div class="change">' +
        '<span class="change-date">' + esc(shortDate(item.date)) + "</span>" +
        "<div><b>" + esc(item.change) + "</b><p>" + esc(item.effect) + "</p></div>" +
      "</div>";
    }).join("");
  }

  function init() {
    stats();
    table();
    changes();

    var source = document.getElementById("perfSource");
    if (source) source.textContent = P.source;
    var rig = document.getElementById("perfRig");
    if (rig) rig.textContent = P.rig;
    var method = document.getElementById("perfMethod");
    if (method) method.textContent = P.method;
    var scene = document.getElementById("perfScene");
    if (scene) scene.textContent = P.sceneNote;

    window.ZeeXChart.render(document.getElementById("fpsChartBig"), {
      height: 340,
      sceneMarker: true,
      gradientId: "perfAreaBig"
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
