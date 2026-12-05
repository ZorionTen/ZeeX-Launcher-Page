/* Admin: two inputs, one button. Everything else lives in tools/release-server.mjs. */
(function () {
  "use strict";

  var HELPER = "http://127.0.0.1:8787";
  var $ = function (id) { return document.getElementById(id); };

  var state = { file: null, busy: false };

  function bytes(n) {
    if (!n) return "0 B";
    var units = ["B", "KB", "MB", "GB"];
    var i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
    return (i === 0 ? n : n.toFixed(1)) + " " + units[i];
  }

  function setState(text, bad) {
    var el = $("state");
    el.textContent = text || "";
    el.style.color = bad ? "#ff8a5c" : "#6f8ca3";
  }

  function encodeNotes(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    for (var i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function refresh() {
    var line = $("fileLine");
    var button = $("publish");

    if (!state.file) {
      line.textContent = "No build selected.";
      button.disabled = true;
      return;
    }

    line.textContent = state.file.name + " · " + bytes(state.file.size);
    button.disabled = state.busy;
  }

  function accept(file) {
    if (!file) return;
    if (!/\.exe$/i.test(file.name)) {
      setState("Pick a .exe build.", true);
      return;
    }
    state.file = file;
    setState("");
    refresh();
  }

  function publish() {
    if (!state.file || state.busy) return;

    state.busy = true;
    refresh();
    setState("0%");

    var xhr = new XMLHttpRequest();
    xhr.open("POST", HELPER + "/api/release", true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("x-filename", state.file.name);
    xhr.setRequestHeader("x-notes", encodeNotes($("notes").value));

    xhr.upload.onprogress = function (event) {
      if (event.lengthComputable) {
        setState(Math.round((event.loaded / event.total) * 100) + "%");
      }
    };

    xhr.onload = function () {
      state.busy = false;
      refresh();

      var data = null;
      try { data = JSON.parse(xhr.responseText || "null"); } catch (error) { data = null; }

      if (xhr.status >= 200 && xhr.status < 300 && data && data.ok) {
        $("notes").value = "";
        state.file = null;
        $("fileInput").value = "";
        refresh();

        var link = document.createElement("a");
        link.href = data.site || "index.html";
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "Published " + (data.version || "release") + " — view site";
        link.style.cssText = "color:#22b8ff;font-size:12px;font-weight:600";
        $("state").textContent = "";
        $("state").appendChild(link);
        return;
      }

      setState((data && data.message) || ("Publish failed (HTTP " + xhr.status + ")"), true);
    };

    xhr.onerror = function () {
      state.busy = false;
      refresh();
      setState("Helper offline — run: node --env-file=.env tools/release-server.mjs", true);
    };

    xhr.send(state.file);
  }

  function health() {
    fetch(HELPER + "/api/health", { cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error("HTTP " + res.status)); })
      .then(function (info) {
        if (!info.github || !info.surge) {
          $("health").textContent = "helper: missing " + (!info.github ? "GITHUB_TOKEN" : "SURGE_TOKEN");
          $("health").style.color = "#ff8a5c";
          return;
        }
        $("health").textContent = "helper: ready · " + info.repo;
      })
      .catch(function () {
        $("health").textContent = "helper: offline";
        $("health").style.color = "#ff8a5c";
      });
  }

  function init() {
    health();
    refresh();

    var drop = $("drop");
    var input = $("fileInput");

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

    $("publish").addEventListener("click", publish);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
