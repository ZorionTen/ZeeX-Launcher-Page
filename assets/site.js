/* Product page: reads the public GitHub releases and renders download + changelog. */
(function () {
  "use strict";

  var CFG = window.ZEEX_CONFIG || {};
  var CACHE_KEY = "zeex.releases.v2";
  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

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

  function buildAsset(release) {
    var assets = (release && release.assets) || [];
    var exes = assets.filter(function (asset) { return /\.exe$/i.test(asset.name); });
    return exes.filter(function (a) { return /^zlauncher\.exe$/i.test(a.name); })[0] ||
      exes.filter(function (a) { return /launcher/i.test(a.name); })[0] ||
      exes[0] || null;
  }

  function notesHtml(body) {
    var lines = String(body || "").replace(/\r/g, "").split("\n")
      .map(function (line) { return line.trim(); })
      .filter(Boolean);

    if (!lines.length) return '<p class="release-notes">No notes for this build.</p>';

    var bullets = lines.filter(function (line) { return /^[-*]\s+/.test(line); });
    if (bullets.length === lines.length) {
      return "<ul>" + bullets.map(function (line) {
        return "<li>" + esc(line.replace(/^[-*]\s+/, "")) + "</li>";
      }).join("") + "</ul>";
    }

    return '<p class="release-notes">' + esc(lines.join("\n")) + "</p>";
  }

  function cacheGet() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var entry = JSON.parse(raw);
      if (!entry || Date.now() - entry.at > (CFG.cacheMs || 600000)) return null;
      return entry.data;
    } catch (error) {
      return null;
    }
  }

  function cacheSet(data) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: data }));
    } catch (error) { /* storage disabled */ }
  }

  function cacheStale() {
    try {
      var entry = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      return entry && entry.data;
    } catch (error) {
      return null;
    }
  }

  function load() {
    var cached = cacheGet();
    if (cached) return Promise.resolve(cached);

    var url = "https://api.github.com/repos/" + CFG.repo.owner + "/" + CFG.repo.name + "/releases?per_page=10";
    return fetch(url, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store"
    }).then(function (res) {
      if (!res.ok) throw new Error(res.status === 403 ? "GitHub API rate limit" : "GitHub HTTP " + res.status);
      return res.json();
    }).then(function (list) {
      var releases = list.filter(function (release) { return !release.draft; });
      releases.sort(function (a, b) {
        return new Date(b.published_at || 0) - new Date(a.published_at || 0);
      });
      cacheSet(releases);
      return releases;
    });
  }

  function wireDownload(latest) {
    var asset = buildAsset(latest);
    var fallback = CFG.releasesPage + "/latest";

    $$("[data-download]").forEach(function (btn) {
      var isCta = btn.getAttribute("data-label") === "cta";

      if (asset) {
        btn.setAttribute("href", asset.browser_download_url);
        btn.removeAttribute("aria-disabled");
        btn.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 7L8 10.5 11.5 7M3 13h10"/></svg>' +
          (isCta ? "Download for Windows" : "Download");
      } else {
        btn.setAttribute("href", fallback);
        btn.removeAttribute("download");
        btn.innerHTML = isCta ? "Download for Windows" : "Download";
      }
    });

    if (latest) {
      var version = String(latest.tag_name || latest.name || "").replace(/^v/i, "");
      if ($("#metaVersion")) $("#metaVersion").textContent = version ? "v" + version : "—";
      if ($("#metaDate")) $("#metaDate").textContent = dateOf(latest.published_at);
      if ($("#metaSize")) $("#metaSize").textContent = asset ? bytes(asset.size) : "—";
    }
  }

  function renderReleases(releases) {
    var mount = $("#releaseList");
    if (!mount) return;

    if (!releases.length) {
      mount.innerHTML = '<div class="empty">No releases yet. <a href="' + esc(CFG.releasesPage) + '">See GitHub</a>.</div>';
      return;
    }

    mount.innerHTML = releases.map(function (release, index) {
      var asset = buildAsset(release);
      var tag = String(release.tag_name || "").replace(/^v/i, "");
      var meta = [dateOf(release.published_at), asset ? bytes(asset.size) : ""].filter(Boolean).join(" · ");

      return '<article class="release">' +
        '<div class="release-head">' +
          '<span class="release-version">' + esc(tag || release.name) + "</span>" +
          (index === 0 ? '<span class="release-tag">latest</span>' : "") +
          (release.prerelease ? '<span class="release-tag beta">pre-release</span>' : "") +
          '<span class="release-date">' + esc(meta) + "</span>" +
          (asset
            ? '<a class="btn outline compact" href="' + esc(asset.browser_download_url) + '">Download</a>'
            : '<a class="btn outline compact" href="' + esc(release.html_url) + '">Release page</a>') +
        "</div>" +
        '<div class="release-body">' + notesHtml(release.body) + "</div>" +
      "</article>";
    }).join("");
  }

  function showError(message) {
    var stale = cacheStale();
    if (stale) {
      wireDownload(stale[0]);
      renderReleases(stale);
      return;
    }

    var mount = $("#releaseList");
    if (mount) {
      mount.innerHTML = '<div class="empty">Could not load releases (' + esc(message) + "). " +
        '<a href="' + esc(CFG.releasesPage) + '">Open GitHub</a>.</div>';
    }
    $$("[data-download]").forEach(function (btn) {
      btn.setAttribute("href", CFG.releasesPage);
      btn.innerHTML = "Download on GitHub";
    });
  }

  function init() {
    if ($("#year")) $("#year").textContent = String(new Date().getFullYear());

    var allLink = $("#allReleases");
    if (allLink && CFG.releasesPage) allLink.href = CFG.releasesPage;

    load()
      .then(function (releases) {
        wireDownload(releases[0] || null);
        renderReleases(releases);
      })
      .catch(function (error) {
        showError(error.message || "unknown error");
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
