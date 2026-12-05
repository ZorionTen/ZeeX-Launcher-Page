/* Product page: latest release -> download buttons and hero meta. */
(function () {
  "use strict";

  var CFG = window.ZEEX_CONFIG || {};
  var R = window.ZeeXReleases;

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function wireDownload(latest) {
    var asset = latest ? R.assetFor(latest) : null;
    var fallback = (CFG.releasesPage || "") + "/latest";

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
      if ($("#metaDate")) $("#metaDate").textContent = R.dateOf(latest.published_at);
      if ($("#metaSize")) $("#metaSize").textContent = asset ? R.bytes(asset.size) : "—";
    }
  }

  function fail() {
    var stale = R.stale();
    if (stale) return wireDownload(stale[0]);

    var fallback = CFG.releasesPage || "#";
    $$("[data-download]").forEach(function (btn) {
      btn.setAttribute("href", fallback);
      btn.innerHTML = "Download on GitHub";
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
