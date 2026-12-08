/* Runtime source for performance data.
   Live: docs/perf-data.json in the engine repo (raw.githubusercontent, CORS, no rate limit).
   Fallback: sessionStorage copy (5 min fresh), then the bundled window.ZEEX_PERF. */
(function () {
  "use strict";

  var URL = "https://raw.githubusercontent.com/ZorionTen/ZeeX-Launcher/main/docs/perf-data.json";
  var KEY = "zeex.perf.v1";
  var TTL = 5 * 60 * 1000;
  var TIMEOUT = 8000;

  function num(value) {
    if (value === null || value === undefined || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function round1(value) {
    return Math.round(value * 10) / 10;
  }

  /* Peak frame time = mirrored p90 spread; only used when max_fps is null. */
  function estimatePeak(row) {
    var median = num(row.median_ms);
    var p90 = num(row.p90_ms);
    var peakMs = median > 0 ? (p90 != null ? 2 * median - p90 : median * 0.6) : null;

    if (!(peakMs > 0)) peakMs = p90 > 0 ? p90 * 0.7 : (median > 0 ? median * 0.6 : null);
    if (!(peakMs > 0)) return null;
    return 1000 / peakMs;
  }

  function normalize(raw, origin) {
    var data = Array.isArray(raw) ? { rows: raw } : (raw || {});

    var rows = (data.rows || []).map(function (row) {
      var fps = num(row.fps);
      var max = num(row.max_fps);
      var estimated = max == null;

      if (estimated) {
        var estimate = estimatePeak(row);
        max = estimate == null ? fps : estimate;
      }

      // a peak can never be below the average; a bad measurement is treated as an estimate
      if (fps != null && max != null && max < fps) {
        max = fps;
        estimated = true;
      }

      var low1 = num(row.low1_fps);
      if (low1 == null) {
        var p99 = num(row.p99_ms);
        low1 = p99 != null && p99 > 0 ? 1000 / p99 : null;
      }

      return {
        date: String(row.date || ""),
        name: row.name || row.build || "build",   // JSON mirror uses `build`
        build: row.build || row.name || "",
        label: row.label || row.name || row.build || "",
        scene: row.scene == null ? null : String(row.scene),
        config: row.config || "",
        fps: fps,
        max_fps: max == null ? null : round1(max),
        max_fps_estimated: estimated,
        low1_fps: low1 == null ? null : round1(low1),
        median_ms: num(row.median_ms),
        p90_ms: num(row.p90_ms),
        p99_ms: num(row.p99_ms),
        draws: num(row.draws),
        prep_ms: num(row.prep_ms),
        copies_ms: num(row.copies_ms),
        copies_mb: num(row.copies_mb),
        copyback_ms: num(row.copyback_ms),
        gpu_ms: num(row.gpu_ms),
        note: row.note || ""
      };
    });

    // last row measured at 360p; the divider sits after it, before the first 720p row
    var sceneChangedAfter = rows.reduce(function (last, row, index) {
      return row.scene === "360p" ? index : last;
    }, -1);

    if (sceneChangedAfter === rows.length - 1) sceneChangedAfter = -1;

    return {
      schema: data.schema || 1,
      updated: data.updated || "",
      rig: data.rig || "",
      method: data.method || "",
      sceneNote: data.sceneNote || "",
      source: data.source || "",
      rows: rows,
      changes: Array.isArray(data.changes) ? data.changes : [],
      sceneChangedAfter: sceneChangedAfter,
      origin: origin
    };
  }

  function readCache(allowStale) {
    try {
      var entry = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (!entry || !entry.data || !Array.isArray(entry.data.rows)) return null;
      if (!allowStale && Date.now() - entry.at > TTL) return null;
      return entry.data;
    } catch (error) {
      return null;
    }
  }

  function writeCache(data) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data: data }));
    } catch (error) { /* storage disabled */ }
  }

  function bundled() {
    return normalize(window.ZEEX_PERF, "bundled");
  }

  function load() {
    var fresh = readCache(false);
    if (fresh) return Promise.resolve(fresh);

    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, TIMEOUT) : null;
    var options = { cache: "no-store" };
    if (controller) options.signal = controller.signal;

    return fetch(URL, options)
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (raw) {
        var data = normalize(raw, "remote");
        if (!data.rows.length) throw new Error("no rows");
        writeCache(data);
        return data;
      })
      .catch(function () {
        return readCache(true) || bundled();
      })
      .then(function (data) {
        if (timer) clearTimeout(timer);
        return data;
      });
  }

  window.ZeeXPerf = { url: URL, load: load, normalize: normalize, bundled: bundled };
})();
