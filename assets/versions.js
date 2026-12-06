/* Versions page: top 10 releases as collapsible cards. */
(function () {
  "use strict";

  var CFG = window.ZEEX_CONFIG || {};
  var R = window.ZeeXReleases;
  var mount = document.getElementById("versionList");

  function render(list) {
    if (!list.length) {
      mount.innerHTML = '<div class="empty">No releases yet. <a href="' + R.esc(CFG.releasesPage) + '">See GitHub</a>.</div>';
      return;
    }

    mount.innerHTML = list.map(function (release, index) {
      var builds = R.buildsFor(release);
      var tag = release.tag_name || release.name || "";
      var sizes = [];

      if (builds.installer) sizes.push("Installer " + R.bytes(builds.installer.size));
      if (builds.portable) sizes.push("Portable " + R.bytes(builds.portable.size));

      var actions = "";
      if (builds.installer) {
        actions += '<a class="btn primary compact version-download" href="' +
          R.esc(builds.installer.browser_download_url) + '" download>Installer</a>';
      }
      if (builds.portable) {
        actions += '<a class="btn outline compact version-download" href="' +
          R.esc(builds.portable.browser_download_url) + '" download>Portable</a>';
      }
      if (!actions) {
        actions = '<a class="btn outline compact" href="' + R.esc(release.html_url) + '">Release page</a>';
      }

      return '<details class="version"' + (index === 0 ? " open" : "") + ">" +
        '<summary class="version-head">' +
          '<span class="version-chevron" aria-hidden="true">' +
            '<svg viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg>' +
          "</span>" +
          '<span class="version-name">' + R.esc(tag) + "</span>" +
          (index === 0 ? '<span class="release-tag">latest</span>' : "") +
          (release.prerelease ? '<span class="release-tag beta">pre-release</span>' : "") +
          '<span class="version-date">' + R.esc(R.dateOf(release.published_at)) + "</span>" +
          '<span class="version-actions">' + actions + "</span>" +
        "</summary>" +
        '<div class="version-body">' +
          R.notesHtml(release.body) +
          '<div class="version-foot">' +
            '<a href="' + R.esc(release.html_url) + '" target="_blank" rel="noopener">Release on GitHub</a>' +
            (sizes.length ? "<span>" + R.esc(sizes.join(" · ")) + "</span>" : "") +
          "</div>" +
        "</div>" +
      "</details>";
    }).join("");

    Array.prototype.forEach.call(mount.querySelectorAll(".version-download"), function (link) {
      link.addEventListener("click", function (event) { event.stopPropagation(); });
    });
  }

  function fail(message) {
    var stale = R.stale();
    if (stale) return render(stale);
    mount.innerHTML = '<div class="empty">Could not load versions (' + R.esc(message) + "). " +
      '<a href="' + R.esc(CFG.releasesPage) + '">Open GitHub</a>.</div>';
  }

  function init() {
    if (document.getElementById("year")) {
      document.getElementById("year").textContent = String(new Date().getFullYear());
    }
    R.load(10).then(render).catch(function (error) {
      fail(error.message || "unknown error");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
