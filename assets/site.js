/* Product page: latest release -> installer / portable buttons and hero meta. */
(function () {
  "use strict";

  var CFG = window.ZEEX_CONFIG || {};
  var R = window.ZeeXReleases;

  var ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true">' +
    '<path d="M8 2v8M4.5 7L8 10.5 11.5 7M3 13h10"/></svg>';

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function setButton(btn, builds) {
    var requested = btn.getAttribute("data-kind") || "installer";
    var asset = builds[requested] || builds.installer || builds.portable;
    var isCta = btn.getAttribute("data-label") === "cta";

    if (!asset) {
      noBuild(btn);
      return;
    }

    var kind = asset === builds.installer ? "installer" : "portable";
    var text;

    if (isCta) text = kind === "installer" ? "Download installer" : "Download portable";
    else if (btn.hasAttribute("data-compact")) text = "Download";
    else text = kind === "installer" ? "Installer" : "Portable .exe";

    btn.setAttribute("href", asset.browser_download_url);
    btn.removeAttribute("aria-disabled");
    btn.innerHTML = ICON + text;

    // if a release only has one build, the secondary button is noise
    btn.hidden = requested === "portable" && !(builds.portable && builds.installer);
    return;
  }

  function noBuild(btn) {
    btn.setAttribute("href", (CFG.releasesPage || "#") + "/latest");
    btn.innerHTML = "Download on GitHub";
    btn.hidden = btn.getAttribute("data-kind") === "portable";
  }

  function wireDownload(latest) {
    var builds = latest ? R.buildsFor(latest) : { installer: null, portable: null };

    $$("[data-download]").forEach(function (btn) { setButton(btn, builds); });
    var sizes = [];
    if (builds.installer) sizes.push("Installer " + R.bytes(builds.installer.size));
    if (builds.portable) sizes.push("Portable " + R.bytes(builds.portable.size));
    var sizeEl = $("#heroSizes");
    if (sizeEl) {
      sizeEl.textContent = sizes.length ? sizes.join(" · ") : "Builds are on GitHub.";
    }

    if (latest) {
      var version = String(latest.tag_name || latest.name || "").replace(/^v/i, "");
      if ($("#metaVersion")) $("#metaVersion").textContent = version ? "v" + version : "—";
      if ($("#sideVersion")) $("#sideVersion").textContent = version ? "v" + version : "—";
      if ($("#metaDate")) $("#metaDate").textContent = R.dateOf(latest.published_at);
    }
  }

  function fail() {
    var stale = R.stale();
    if (stale) return wireDownload(stale[0]);

    var fallback = CFG.releasesPage || "#";
    $$("[data-download]").forEach(function (btn) {
      btn.setAttribute("href", fallback);
      btn.innerHTML = "Download on GitHub";
      btn.hidden = false;
    });
  }

  function init() {
    if ($("#year")) $("#year").textContent = String(new Date().getFullYear());

    R.load(10)
      .then(function (releases) { wireDownload(releases[0] || null); })
      .catch(fail);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
