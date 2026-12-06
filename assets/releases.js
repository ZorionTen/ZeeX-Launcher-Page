/* Shared GitHub release loading and formatting. */
(function () {
  "use strict";

  var CFG = window.ZEEX_CONFIG || {};
  var CACHE_KEY = "zeex.releases.v3";

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function bytes(n) {
    if (!n) return "";
    var units = ["B", "KB", "MB", "GB"];
    var i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
    return (i === 0 ? n : n.toFixed(1)) + " " + units[i];
  }

  function dateOf(text) {
    if (!text) return "";
    var d = new Date(text);
    if (isNaN(d.getTime())) return String(text);
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function assetFor(release) {
    var assets = (release && release.assets) || [];
    var exes = assets.filter(function (asset) { return /\.exe$/i.test(asset.name); });
    return exes.filter(function (asset) { return /^zlauncher\.exe$/i.test(asset.name); })[0] ||
      exes.filter(function (asset) { return /launcher/i.test(asset.name); })[0] ||
      exes[0] || null;
  }

  /* installer = *Setup*.exe, portable = the plain ZLauncher.exe */
  function buildsFor(release) {
    var exes = ((release && release.assets) || [])
      .filter(function (asset) { return /\.exe$/i.test(asset.name); });

    var installer = exes.filter(function (asset) { return /setup|install/i.test(asset.name); })[0] || null;

    var portable = exes.filter(function (asset) {
      if (asset === installer) return false;
      return /^zlauncher\.exe$/i.test(asset.name) || /portable/i.test(asset.name);
    })[0] || exes.filter(function (asset) { return asset !== installer; })[0] || null;

    return { installer: installer, portable: portable };
  }

  function inline(text) {
    var out = esc(text);
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return out;
  }

  function notesHtml(body) {
    var lines = String(body || "").replace(/\r/g, "").split("\n");
    var html = [];
    var para = [];
    var list = null;

    function flushPara() {
      if (!para.length) return;
      html.push("<p>" + para.map(inline).join("<br>") + "</p>");
      para = [];
    }

    function flushList() {
      if (!list) return;
      html.push("<ul>" + list.map(function (item) { return "<li>" + inline(item) + "</li>"; }).join("") + "</ul>");
      list = null;
    }

    function flush() {
      flushPara();
      flushList();
    }

    var blankBefore = true;

    lines.forEach(function (raw) {
      var line = raw.trim();

      if (!line) { flush(); blankBefore = true; return; }
      if (/^```/.test(line)) { flush(); blankBefore = false; return; }

      var heading = line.match(/^#{1,6}\s+(.*)$/);
      if (heading) {
        flush();
        html.push('<p class="md-heading">' + inline(heading[1]) + "</p>");
        blankBefore = false;
        return;
      }

      // markdown table rules are noise; rows become one readable line
      if (/^\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.indexOf("-") !== -1) return;
      if (/^\|.*\|$/.test(line)) {
        flush();
        var cells = line.split("|").map(function (cell) { return cell.trim(); })
          .filter(function (cell) { return cell; });
        html.push('<p class="md-row">' + cells.map(inline).join(" · ") + "</p>");
        blankBefore = false;
        return;
      }

      var bullet = line.match(/^[-*]\s+(.*)$/);
      if (bullet) {
        flushPara();
        if (blankBefore) flushList();
        list = list || [];
        list.push(bullet[1]);
        blankBefore = false;
        return;
      }

      // a wrapped line under a bullet continues that bullet
      if (list && !blankBefore) {
        list[list.length - 1] += " " + line.replace(/^>\s*/, "");
        return;
      }

      flushList();
      para.push(line.replace(/^>\s*/, ""));
      blankBefore = false;
    });

    flush();

    if (!html.length) return '<p class="release-notes">No notes for this build.</p>';
    return html.join("");
  }

  function fromCache() {
    try {
      var entry = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      if (!entry || Date.now() - entry.at > (CFG.cacheMs || 600000)) return null;
      return entry.data;
    } catch (error) {
      return null;
    }
  }

  function staleCache() {
    try {
      var entry = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      return entry && entry.data;
    } catch (error) {
      return null;
    }
  }

  function load(perPage) {
    var cached = fromCache();
    if (cached) return Promise.resolve(cached);

    var count = perPage || 10;
    var url = "https://api.github.com/repos/" + CFG.repo.owner + "/" + CFG.repo.name +
      "/releases?per_page=" + count;

    return fetch(url, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" })
      .then(function (res) {
        if (!res.ok) {
          throw new Error(res.status === 403 ? "GitHub API rate limit" : "GitHub HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (list) {
        var releases = list.filter(function (release) { return !release.draft; });
        releases.sort(function (a, b) {
          return new Date(b.published_at || 0) - new Date(a.published_at || 0);
        });
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: releases })); } catch (error) { /* storage off */ }
        return releases;
      });
  }

  window.ZeeXReleases = {
    load: load,
    assetFor: assetFor,
    buildsFor: buildsFor,
    notesHtml: notesHtml,
    esc: esc,
    bytes: bytes,
    dateOf: dateOf,
    stale: staleCache
  };
})();
