/* Admin panel: manual build upload + releases.json publication over the GitHub API. */
(function () {
  "use strict";

  var CFG = window.ZEEX_CONFIG || {};
  var api = window.ZeeXApi;
  var $ = function (id) { return document.getElementById(id); };
  var LS = "zeex.admin.";

  var state = {
    token: "",
    source: { owner: "ZorionTen", name: "ZeeX-Launcher" },
    site: { owner: "ZorionTen", name: "ZeeX-Launcher-Page", branch: "main" },
    file: null,
    fileSha: "",
    releases: [],        // cached copy of releases.json
    releasesSha: "",     // blob sha of releases.json in the site repo
    uploadTarget: "site",
    surgeDomain: "zeex.surge.sh",
    proxy: (CFG.uploadProxy || "").trim()
  };

  /* ---------------------------------------------------------------- utils */
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function bytes(n) {
    if (!n) return "0 B";
    var units = ["B", "KB", "MB", "GB"];
    var i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
    return (i === 0 ? n : n.toFixed(1)) + " " + units[i];
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  var logLines = [];
  function log(message, kind) {
    var line = "[" + new Date().toLocaleTimeString("en-GB") + "] " + message;
    logLines.push({ text: line, kind: kind || "" });
    if (logLines.length > 100) logLines.shift();
    var el = $("log");
    el.innerHTML = logLines.map(function (entry) {
      var cls = entry.kind ? ' class="' + entry.kind + '"' : "";
      return "<span" + cls + ">" + esc(entry.text) + "</span>";
    }).join("\n");
    el.scrollTop = el.scrollHeight;
  }

  function fail(where, error) {
    var message = error && error.message ? error.message : String(error);
    log(where + ": " + message, "err");
    if (error && error.data && error.data.errors) {
      log("  " + JSON.stringify(error.data.errors), "dim");
    }
    if (error && error.status === 401) log("  Token rejected — check it is a fine-grained PAT with the repos selected.", "dim");
    if (error && error.status === 403) log("  Forbidden — the token needs Contents/Releases write on this repo.", "dim");
    if (error && error.status === 404) log("  Not found — check owner/repo names and that the token can see the repo.", "dim");
  }

  function repoFor(target) {
    return target === "source" ? state.source : state.site;
  }

  /* ---------------------------------------------------------------- config */
  function readState() {
    try {
      var saved = JSON.parse(localStorage.getItem(LS + "state") || "{}");
      if (saved.token) state.token = saved.token;
      if (saved.source) state.source = Object.assign(state.source, saved.source);
      if (saved.site) state.site = Object.assign(state.site, saved.site);
      if (saved.surgeDomain) state.surgeDomain = saved.surgeDomain;
      if (typeof saved.proxy === "string") state.proxy = saved.proxy;
    } catch (err) { /* ignore corrupt storage */ }

    if (CFG.sourceRepo) state.source = Object.assign(state.source, CFG.sourceRepo);
    if (CFG.siteRepo) state.site = Object.assign(state.site, CFG.siteRepo);
    if (!state.proxy && CFG.uploadProxy) state.proxy = CFG.uploadProxy;

    $("token").value = state.token;
    $("proxyUrl").value = state.proxy;
    $("srcOwner").value = state.source.owner;
    $("srcName").value = state.source.name;
    $("siteOwner").value = state.site.owner;
    $("siteName").value = state.site.name;
    $("siteBranch").value = state.site.branch;
    $("deployCmd").value = "npx surge . " + state.surgeDomain;
    $("relDate").value = today();
    syncApi();
  }

  function saveState() {
    localStorage.setItem(LS + "state", JSON.stringify({
      token: state.token,
      source: state.source,
      site: state.site,
      surgeDomain: state.surgeDomain,
      proxy: state.proxy
    }));
  }

  function syncApi() {
    state.source = { owner: $("srcOwner").value.trim(), name: $("srcName").value.trim() };
    state.site = {
      owner: $("siteOwner").value.trim(),
      name: $("siteName").value.trim(),
      branch: $("siteBranch").value.trim() || "main"
    };
    state.token = $("token").value.trim();
    api.configure({ token: state.token, source: state.source, site: state.site });
  }

  /* ---------------------------------------------------------------- form */
  function collectForm() {
    var notes = $("relNotes").value.split(/\r?\n/).map(function (line) {
      return line.replace(/^[-*]\s*/, "").trim();
    }).filter(Boolean);

    var version = $("relVersion").value.trim().replace(/^v/i, "");
    var tag = $("relTag").value.trim() || (version ? "v" + version : "");

    return {
      version: version,
      tag: tag,
      channel: $("relChannel").value,
      date: $("relDate").value || today(),
      size: state.file ? state.file.size : 0,
      sha256: state.fileSha,
      url: $("assetUrl").value.trim(),
      notes: notes,
      sourceUrl: $("relSource").value.trim()
    };
  }

  function fillForm(release) {
    $("relVersion").value = release.version || "";
    $("relTag").value = release.tag || "";
    $("relChannel").value = release.channel || "stable";
    $("relDate").value = release.date || today();
    $("assetUrl").value = release.url || "";
    $("relSource").value = release.sourceUrl || "";
    $("relNotes").value = Array.isArray(release.notes)
      ? release.notes.join("\n")
      : String(release.notes || "");
  }

  function updateFileChips() {
    var chips = $("fileChips");
    if (!state.file) {
      chips.innerHTML = '<span class="chip">no file selected</span>';
      $("btnUpload").disabled = true;
      return;
    }
    chips.innerHTML = [
      '<span class="chip">' + esc(state.file.name) + "</span>",
      '<span class="chip">' + bytes(state.file.size) + "</span>",
      '<span class="chip">sha256 ' + esc(state.fileSha || "…") + "</span>"
    ].join("");
    $("btnUpload").disabled = !state.fileSha;
  }

  function updateUploadWarn() {
    var target = $("uploadTarget").value;
    $("uploadWarn").hidden = target !== "source";
  }

  /* ---------------------------------------------------------------- publish */
  function normalize(data) {
    var list = Array.isArray(data) ? data : ((data && data.releases) || []);
    list = list.filter(function (r) { return r && r.version; });
    list.sort(function (a, b) {
      var da = new Date(a.date || 0).getTime();
      var db = new Date(b.date || 0).getTime();
      if (db !== da) return db - da;
      return String(b.version).localeCompare(String(a.version), undefined, { numeric: true });
    });
    return {
      updated: (data && data.updated) || new Date().toISOString(),
      latest: list.length ? list[0].version : null,
      releases: list
    };
  }

  function loadPublished(silent) {
    syncApi();

    if (!state.token) {
      return fetch((CFG.releasesFile || "releases.json") + "?t=" + Date.now(), { cache: "no-store" })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (data) {
          state.releasesSha = "";
          state.releases = normalize(data).releases;
          renderPublished();
          if (!silent) log("Loaded the deployed releases.json (" + state.releases.length + "). Add a token to publish.", "dim");
          return state.releases;
        })
        .catch(function (error) {
          fail("Load releases.json", error);
          return state.releases;
        });
    }

    return api.getFile(state.site, CFG.releasesFile || "releases.json", state.site.branch)
      .then(function (file) {
        state.releasesSha = file.sha;
        state.releases = normalize(JSON.parse(file.text || "{}")).releases;
        renderPublished();
        if (!silent) log("Loaded releases.json from " + state.site.owner + "/" + state.site.name + " (" + state.releases.length + ")", "ok");
        return state.releases;
      })
      .catch(function (error) {
        if (error.status === 404) {
          state.releasesSha = "";
          if (!silent) log("No releases.json yet in the site repo — publishing will create it.", "dim");
          return state.releases;
        }
        fail("Load releases.json", error);
        throw error;
      });
  }

  function publish() {
    syncApi();
    var release = collectForm();
    if (!release.version) {
      log("Publish: version is required", "err");
      return Promise.resolve();
    }
    if (!release.url) {
      release.url = (CFG.downloadsPath || "downloads/") + (state.file ? state.file.name : (CFG.fallbackAsset || "ZLauncher.exe"));
      $("assetUrl").value = release.url;
      log("No download URL — using site path " + release.url, "dim");
    }

    $("publishState").textContent = "publishing…";

    return loadPublished(true)
      .then(function () {
        var list = state.releases.filter(function (r) { return r.version !== release.version; });
        list.unshift(release);
        var payload = normalize({ releases: list, updated: new Date().toISOString() });
        var text = JSON.stringify(payload, null, 2) + "\n";

        return api.putFile(
          state.site,
          CFG.releasesFile || "releases.json",
          text,
          "release: " + release.version,
          state.releasesSha,
          state.site.branch
        ).then(function (result) {
          state.releasesSha = result.content.sha;
          state.releases = payload.releases;
          renderPublished();
          $("publishState").textContent = "published " + new Date().toLocaleTimeString("en-GB");
          log("Published " + release.version + " to " + state.site.owner + "/" + state.site.name, "ok");
          if (!(CFG.remoteReleases || "").trim()) {
            log("Site reads the local copy — redeploy with: npx surge . " + state.surgeDomain, "dim");
          }
        });
      })
      .catch(function (error) {
        $("publishState").textContent = "failed";
        fail("Publish", error);
      });
  }

  function downloadJson() {
    var payload = normalize({
      updated: new Date().toISOString(),
      releases: [collectForm()].concat(state.releases.filter(function (r) {
        return r.version !== $("relVersion").value.trim().replace(/^v/i, "");
      }))
    });
    var blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "releases.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    log("Downloaded releases.json (commit it to the site repo or deploy the folder)", "ok");
  }

  /* ---------------------------------------------------------------- render */
  function renderPublished() {
    var mount = $("publishedList");
    $("publishedState").textContent = state.releases.length + " release" + (state.releases.length === 1 ? "" : "s");
    if (!state.releases.length) {
      mount.innerHTML = '<div class="empty" style="padding:18px">No releases published.</div>';
      return;
    }
    mount.innerHTML = state.releases.map(function (release) {
      return '<div class="release-item">' +
        '<div class="meta">' +
          '<div class="v">' + esc(release.version) + ' <span class="chip" style="margin-left:6px">' + esc(release.channel || "stable") + "</span></div>" +
          '<div class="d">' + esc(release.date || "") + " · " + esc((release.notes && release.notes[0]) || "no notes") + "</div>" +
        "</div>" +
        '<span class="size">' + esc(bytes(release.size)) + "</span>" +
        (release.url ? '<a class="btn ghost compact" href="' + esc(release.url) + '" target="_blank" rel="noopener">Open</a>' : "") +
        '<button class="btn ghost compact" type="button" data-edit="' + esc(release.version) + '">Edit</button>' +
      "</div>";
    }).join("");

    Array.prototype.forEach.call(mount.querySelectorAll("[data-edit]"), function (btn) {
      btn.addEventListener("click", function () {
        var version = btn.getAttribute("data-edit");
        var release = state.releases.filter(function (r) { return r.version === version; })[0];
        if (release) {
          fillForm(release);
          log("Editing " + version + " in the form", "dim");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    });
  }

  function renderGhReleases(list) {
    var mount = $("ghList");
    $("ghState").textContent = list.length + " found";
    if (!list.length) {
      mount.innerHTML = '<div class="empty" style="padding:18px">No releases in ' + esc(state.source.owner + "/" + state.source.name) + ".</div>";
      return;
    }
    mount.innerHTML = list.map(function (release) {
      var assets = (release.assets || []).map(function (a) { return a.name; }).join(", ");
      return '<div class="release-item">' +
        '<div class="meta">' +
          '<div class="v">' + esc(release.tag_name) + (release.draft ? ' <span class="chip">draft</span>' : "") + "</div>" +
          '<div class="d">' + esc((release.published_at || release.created_at || "").slice(0, 10)) +
            " · " + esc(release.name || "") + (assets ? " · " + esc(assets) : " · no assets") + "</div>" +
        "</div>" +
        '<button class="btn ghost compact" type="button" data-import="' + release.id + '">Import</button>' +
        '<button class="btn outline compact" type="button" data-target="' + release.id + '">Use for upload</button>' +
      "</div>";
    }).join("");

    Array.prototype.forEach.call(mount.querySelectorAll("[data-import]"), function (btn) {
      btn.addEventListener("click", function () {
        var id = Number(btn.getAttribute("data-import"));
        var release = list.filter(function (r) { return r.id === id; })[0];
        if (!release) return;
        var body = String(release.body || "");
        fillForm({
          version: String(release.tag_name || "").replace(/^v/i, ""),
          tag: release.tag_name,
          channel: release.prerelease ? "beta" : "stable",
          date: (release.published_at || release.created_at || "").slice(0, 10) || today(),
          url: (release.assets && release.assets[0] && release.assets[0].browser_download_url) || "",
          notes: body.split(/\r?\n/).filter(Boolean),
          sourceUrl: release.html_url
        });
        log("Imported " + release.tag_name + " from the source repo", "ok");
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    Array.prototype.forEach.call(mount.querySelectorAll("[data-target]"), function (btn) {
      btn.addEventListener("click", function () {
        $("uploadTarget").value = "source";
        $("releaseId").value = btn.getAttribute("data-target");
        updateUploadWarn();
        log("Upload target set to source release " + btn.getAttribute("data-target"), "dim");
      });
    });
  }

  /* ---------------------------------------------------------------- actions */
  function testToken() {
    syncApi();
    saveState();
    $("connState").textContent = "checking…";
    api.whoami().then(function (user) {
      $("connState").textContent = "✓ " + user.login;
      log("Token valid for " + user.login + " (" + (user.type || "user") + ")", "ok");
      saveState();
    }).catch(function (error) {
      $("connState").textContent = "failed";
      fail("Token", error);
    });
  }

  function createRelease() {
    syncApi();
    var release = collectForm();
    var repo = repoFor($("uploadTarget").value);
    if (!release.tag) {
      log("Create release: tag is required", "err");
      return;
    }
    $("btnCreateRelease").disabled = true;
    api.createRelease(repo, {
      tag_name: release.tag,
      name: release.version ? "ZeeX " + release.version : release.tag,
      body: (release.notes || []).join("\n"),
      draft: false,
      prerelease: release.channel !== "stable"
    }).then(function (created) {
      $("releaseId").value = String(created.id);
      log("Created release " + created.tag_name + " in " + repo.owner + "/" + repo.name + " (id " + created.id + ")", "ok");
      if (created.html_url) $("relSource").value = created.html_url;
    }).catch(function (error) {
      fail("Create release", error);
    }).then(function () {
      $("btnCreateRelease").disabled = false;
    });
  }

  function upload() {
    syncApi();
    var target = $("uploadTarget").value;
    var repo = repoFor(target);
    var id = $("releaseId").value.trim();

    if (!state.file) { log("Upload: choose a file first", "err"); return; }
    if (!state.token) { log("Upload: token required", "err"); return; }
    if (!id) {
      log("Upload: no release id — press Create release first", "err");
      return;
    }

    $("btnUpload").disabled = true;
    $("uploadProgress").textContent = "0%";
    log("Uploading " + state.file.name + " (" + bytes(state.file.size) + ") to " + repo.owner + "/" + repo.name + " release " + id + "…");

    var proxy = (state.proxy || "").trim();
    var job;

    if (proxy) {
      job = api.helperHealth(proxy).then(function (health) {
        log("Helper online · deploy via " + (health.deploy || "cli").toUpperCase() +
          (health.deploy === "api" ? " (SURGE_TOKEN)" : " (npx surge)"), "dim");
        return api.uploadViaHelper(proxy, repo, Number(id), state.file, function (pct) {
          $("uploadProgress").textContent = pct + "%";
        });
      }).catch(function (error) {
        if (error && error.status) throw error; // GitHub error from the helper
        log("Helper not reachable at " + proxy + " — trying the direct GitHub call", "dim");
        return api.uploadAsset(repo, Number(id), state.file, function (pct) {
          $("uploadProgress").textContent = pct + "%";
        }).catch(function (directError) {
          throw new Error("Upload needs the helper (uploads.github.com blocks browsers). Run: node tools/release-server.mjs");
        });
      });
    } else {
      job = api.uploadAsset(repo, Number(id), state.file, function (pct) {
        $("uploadProgress").textContent = pct + "%";
      });
    }

    job.then(function (asset) {
      $("uploadProgress").textContent = "done";
      log("Uploaded " + asset.name + " (" + bytes(asset.size) + ")", "ok");
      if (target === "site") {
        $("assetUrl").value = asset.browser_download_url;
        log("Download URL set to the public asset", "ok");
      } else {
        log("Private repo asset URL is not public — copy the build to downloads/ for the site", "dim");
      }
      if (!state.fileSha) return;
      log("SHA-256 " + state.fileSha, "dim");
    }).catch(function (error) {
      $("uploadProgress").textContent = "failed";
      fail("Upload", error);
    }).then(function () {
      $("btnUpload").disabled = false;
    });
  }

  function deploy() {
    var proxy = (state.proxy || "").trim();
    var domain = state.surgeDomain;
    if (!proxy) {
      log("Deploy: set the local helper URL first", "err");
      return;
    }
    $("btnDeploy").disabled = true;
    $("deployState").textContent = "deploying…";
    log("Deploying the folder to " + domain + " through the helper…");
    api.helperDeploy(proxy, domain).then(function (result) {
      $("deployState").textContent = "deployed";
      log("Deploy finished" + (result && result.url ? ": " + result.url : ""), "ok");
      if (result && result.output) log(result.output.trim(), "dim");
    }).catch(function (error) {
      $("deployState").textContent = "failed";
      fail("Deploy", error);
    }).then(function () {
      $("btnDeploy").disabled = false;
    });
  }

  function loadGh() {
    syncApi();
    $("ghState").textContent = "loading…";
    api.listReleases(state.source, 20).then(function (list) {
      renderGhReleases(list);
      log("Loaded " + list.length + " releases from " + state.source.owner + "/" + state.source.name, "ok");
    }).catch(function (error) {
      $("ghState").textContent = "failed";
      fail("Load GitHub releases", error);
    });
  }

  /* ---------------------------------------------------------------- wiring */
  function wireFile() {
    var drop = $("drop");
    var input = $("fileInput");

    function accept(file) {
      if (!file) return;
      state.file = file;
      state.fileSha = "";
      updateFileChips();
      log("Selected " + file.name + " (" + bytes(file.size) + ")");
      api.sha256(file).then(function (digest) {
        state.fileSha = digest;
        updateFileChips();
        log("SHA-256 " + digest, "ok");
      }).catch(function (error) {
        log("SHA-256: " + error.message, "err");
      });

      if (!/\.(exe|zip|msi|7z)$/i.test(file.name)) {
        log("Note: the launcher normally ships as ZLauncher.exe", "dim");
      }
    }

    drop.addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () { accept(input.files && input.files[0]); });
    drop.addEventListener("dragover", function (event) {
      event.preventDefault();
      drop.classList.add("over");
    });
    drop.addEventListener("dragleave", function () { drop.classList.remove("over"); });
    drop.addEventListener("drop", function (event) {
      event.preventDefault();
      drop.classList.remove("over");
      accept(event.dataTransfer.files && event.dataTransfer.files[0]);
    });
  }

  function init() {
    readState();
    wireFile();
    updateFileChips();
    updateUploadWarn();
    log("Admin ready. Token lives in this browser only.", "dim");

    $("btnTest").addEventListener("click", function () { saveState(); testToken(); });
    $("tokenForm").addEventListener("submit", function (event) { event.preventDefault(); });
    $("btnForget").addEventListener("click", function () {
      localStorage.removeItem(LS + "state");
      state.token = "";
      $("token").value = "";
      syncApi();
      $("connState").textContent = "token forgotten";
      log("Token cleared from this browser", "dim");
    });

    $("token").addEventListener("change", function () { syncApi(); saveState(); });
    $("proxyUrl").addEventListener("change", function () {
      state.proxy = $("proxyUrl").value.trim();
      saveState();
    });
    ["srcOwner", "srcName", "siteOwner", "siteName", "siteBranch"].forEach(function (id) {
      $(id).addEventListener("change", function () { syncApi(); saveState(); });
    });

    $("uploadTarget").addEventListener("change", function () {
      updateUploadWarn();
      $("releaseId").value = "";
    });

    $("btnCreateRelease").addEventListener("click", createRelease);
    $("btnUpload").addEventListener("click", upload);
    $("btnPublish").addEventListener("click", publish);
    $("btnDeploy").addEventListener("click", deploy);
    $("btnDownload").addEventListener("click", downloadJson);
    $("btnLoadGh").addEventListener("click", loadGh);
    $("btnLoadPublished").addEventListener("click", function () { loadPublished(false); });
    $("btnClearLog").addEventListener("click", function () {
      logLines = [];
      $("log").textContent = "";
    });
    $("btnCopyCmd").addEventListener("click", function () {
      var cmd = $("deployCmd").value;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(cmd).then(function () {
          log("Copied: " + cmd, "ok");
        }).catch(function () { log("Copy failed — select the command manually", "err"); });
      } else {
        $("deployCmd").select();
      }
    });
    $("deployCmd").addEventListener("change", function () {
      var parts = $("deployCmd").value.trim().split(/\s+/);
      state.surgeDomain = parts[parts.length - 1] || state.surgeDomain;
      saveState();
    });

    // Prefill the form with the currently published latest release.
    loadPublished(true).then(function (list) {
      if (list && list.length && !$("relVersion").value) fillForm(list[0]);
    }).catch(function () { /* handled above */ });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
