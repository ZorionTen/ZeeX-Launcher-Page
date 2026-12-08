/* Performance page: stats, measurements table, change list, chart.
   Renders the bundled snapshot first, then re-renders when the live JSON arrives. */
(function () {
  "use strict";

  var initial = window.ZeeXPerf
    ? window.ZeeXPerf.bundled()
    : { rows: (window.ZEEX_PERF && window.ZEEX_PERF.rows) || [], changes: [], sceneNote: "", rig: "", method: "" };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function shortDate(value) {
    var d = new Date(value + "T00:00:00Z");
    if (isNaN(d.getTime())) return String(value || "");
    return d.getUTCDate() + " Dec";
  }

  function delta(a, b) {
    if (!a || typeof a !== "number" || typeof b !== "number") return "—";
    var value = ((b - a) / a) * 100;
    var sign = value > 0 ? "+" : "−";
    return sign + Math.abs(value).toFixed(1) + "%";
  }

  function one(n) {
    return typeof n === "number" ? n.toFixed(1) : "—";
  }

  function setStat(id, value, note) {
    var valueEl = document.getElementById(id);
    var noteEl = document.getElementById(id + "Note");
    if (valueEl) valueEl.textContent = value;
    if (noteEl) noteEl.textContent = note;
  }

  function renderStats(P) {
    var rows = P.rows;
    var first = rows[0];
    var last = rows[rows.length - 1];

    setStat("statFps", delta(first.fps, last.fps), one(first.fps) + " → " + one(last.fps) + " fps");
    setStat("statFrame", delta(first.median_ms, last.median_ms),
      one(first.median_ms) + " → " + one(last.median_ms) + " ms");
    setStat("statCopies", delta(first.copies_ms, last.copies_ms),
      one(first.copies_ms) + " → " + one(last.copies_ms) + " ms");
    setStat("statP99", delta(first.p99_ms, last.p99_ms),
      (typeof first.p99_ms === "number" ? Math.round(first.p99_ms) : "—") + " → " +
      one(last.p99_ms) + " ms");
  }

  function renderTable(P) {
    var body = document.getElementById("perfRows");
    if (!body) return;

    body.innerHTML = P.rows.map(function (row, index) {
      var warm = index > P.sceneChangedAfter && P.sceneChangedAfter >= 0 ? ' class="warm-row"' : "";
      return "<tr" + warm + ">" +
        "<td>" + esc(shortDate(row.date)) + "</td>" +
        "<td>" + esc(row.name) + "</td>" +
        "<td class=\"num\">" + one(row.fps) + "</td>" +
        "<td class=\"num\">" + one(row.median_ms) + "</td>" +
        "<td class=\"num\">" + one(row.p90_ms) + "</td>" +
        "<td class=\"num\">" + one(row.p99_ms) + "</td>" +
        "<td class=\"num\">" + one(row.copies_ms) + "</td>" +
        "<td class=\"num\">" + (typeof row.draws === "number" ? row.draws : "—") + "</td>" +
      "</tr>";
    }).join("");
  }

  function renderChanges(P) {
    var mount = document.getElementById("changeList");
    if (!mount) return;

    mount.innerHTML = P.changes.map(function (item) {
      return '<div class="change">' +
        '<span class="change-date">' + esc(shortDate(item.date)) + "</span>" +
        "<div><b>" + esc(item.change) + "</b><p>" + esc(item.effect) + "</p></div>" +
      "</div>";
    }).join("");
  }

  function renderMeta(P) {
    var source = document.getElementById("perfSource");
    if (source) source.textContent = P.source || "docs/perf-data.json";
    var rig = document.getElementById("perfRig");
    if (rig) rig.textContent = P.rig || "—";
    var method = document.getElementById("perfMethod");
    if (method) method.textContent = P.method || "—";
    var scene = document.getElementById("perfScene");
    if (scene) scene.textContent = P.sceneNote || "Scene 360p → 720p on 6 Dec";
  }

  function render(P) {
    if (!P || !P.rows || !P.rows.length) return;
    renderStats(P);
    renderTable(P);
    renderChanges(P);
    renderMeta(P);

    window.ZeeXChart.render(document.getElementById("fpsChartBig"), {
      height: 340,
      sceneMarker: true,
      gradientId: "perfAreaBig",
      data: P
    });
  }

  function init() {
    render(initial);

    if (window.ZeeXPerf) {
      window.ZeeXPerf.load().then(render).catch(function () { /* bundled already shown */ });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
