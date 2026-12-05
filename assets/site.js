/* Product page: reads releases.json, fills the download button and changelog. */
(function () {
  "use strict";

  var CFG = window.ZEEX_CONFIG || {};
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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

  function releasesUrl() {
    var remote = (CFG.remoteReleases || "").trim();
    if (!remote) return "releases.json";
    return remote;
  }

  function loadReleases() {
    return fetch(releasesUrl() + (releasesUrl().indexOf("?") === -1 ? "?t=" + Date.now() : ""), { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        var list = Array.isArray(data) ? data : (data.releases || []);
        list.sort(function (a, b) {
          return new Date(b.date || 0) - new Date(a.date || 0);
        });
        return { list: list, latest: list[0] || null, updated: (data && data.updated) || "" };
      });
  }

  function assetHref(release) {
    if (!release) return "";
    if (release.url) {
      if (/^(https?:)?\/\//i.test(release.url)) return release.url;
      if (release.url.indexOf("github.com/") === 0) return "https://" + release.url;
      return release.url.replace(/^\/+/, "");
    }
    if (release.asset) return (CFG.downloadsPath || "downloads/") + release.asset;
    return "";
  }

  function wireDownload(latest) {
    var buttons = $$("[data-download]");
    var href = assetHref(latest);
    var label = latest ? "Download " + latest.version : "Download";
    var metaVersion = $("#metaVersion");
    var metaDate = $("#metaDate");
    var metaSize = $("#metaSize");
    var heroMeta = $("#heroMeta");

    buttons.forEach(function (btn) {
      if (href) {
        btn.setAttribute("href", href);
        btn.setAttribute("download", "");
        btn.removeAttribute("aria-disabled");
        btn.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 7L8 10.5 11.5 7M3 13h10"/></svg>' +
          (btn.getAttribute("data-label") === "cta" ? label : (btn.getAttribute("data-label") || label));
      } else {
        btn.setAttribute("href", "#changelog");
        btn.removeAttribute("download");
        btn.setAttribute("aria-disabled", "true");
        btn.setAttribute("title", "No build published yet");
        btn.innerHTML = btn.getAttribute("data-label") === "cta" ? "Build not published yet" : "Download";
      }
    });

    if (latest) {
      if (metaVersion) metaVersion.textContent = latest.version;
      if (metaDate) metaDate.textContent = dateOf(latest.date);
      if (metaSize) metaSize.textContent = bytes(latest.size) || "—";
      if (heroMeta) heroMeta.hidden = false;
      var versionChip = $("#versionChip");
      if (versionChip) versionChip.textContent = "v" + String(latest.version).replace(/^v/, "");
    } else if (heroMeta) {
      heroMeta.hidden = false;
    }
  }

  function renderReleases(latest, list) {
    var mount = $("#releaseList");
    if (!mount) return;

    if (!list.length) {
      mount.innerHTML = '<div class="empty">No builds published yet. The first release will appear here.</div>';
      return;
    }

    mount.innerHTML = list.map(function (release, index) {
      var notes = Array.isArray(release.notes)
        ? "<ul>" + release.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>"
        : '<p class="release-notes">' + esc(release.notes || "No notes for this build.") + "</p>";

      var href = assetHref(release);
      var channel = (release.channel || "stable").toLowerCase();
      var size = bytes(release.size);
      var meta = [dateOf(release.date), size, release.sha256 ? "sha256 " + String(release.sha256).slice(0, 12) + "…" : ""]
        .filter(Boolean).join(" · ");

      return '<article class="release">' +
        '<div class="release-head">' +
          '<span class="release-version">' + esc(release.version) + "</span>" +
          (index === 0 ? '<span class="release-tag">latest</span>' : "") +
          (channel !== "stable" ? '<span class="release-tag beta">' + esc(channel) + "</span>" : "") +
          '<span class="release-date">' + esc(meta) + "</span>" +
          (href
            ? '<a class="btn outline compact" href="' + esc(href) + '" download>Download</a>'
            : '<button class="btn outline compact" type="button" disabled>Unavailable</button>') +
        "</div>" +
        '<div class="release-body">' + notes + "</div>" +
      "</article>";
    }).join("");
  }

  function renderUpdated(updated) {
    var el = $("#lastUpdated");
    if (el && updated) el.textContent = "Updated " + dateOf(updated);
  }

  function showError(message) {
    var mount = $("#releaseList");
    if (mount) {
      mount.innerHTML = '<div class="empty">Could not load releases.json — ' + esc(message) + ".</div>";
    }
    var buttons = $$("[data-download]");
    buttons.forEach(function (btn) {
      if (btn.getAttribute("href") === "#changelog") return;
      btn.setAttribute("href", "#changelog");
      btn.innerHTML = "Build not published yet";
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  function init() {
    var year = $("#year");
    if (year) year.textContent = String(new Date().getFullYear());

    loadReleases()
      .then(function (data) {
        wireDownload(data.latest);
        renderReleases(data.latest, data.list);
        renderUpdated(data.updated);
      })
      .catch(function (error) {
        showError(error.message || "unknown error");
      });
  }
})();
