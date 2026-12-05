/* Thin GitHub REST client used by the admin panel.
   Nothing secret is stored anywhere except this browser's localStorage. */
(function () {
  "use strict";

  var API = "https://api.github.com";
  var UPLOADS = "https://uploads.github.com";

  var state = {
    token: "",
    source: { owner: "ZorionTen", name: "ZeeX-Launcher" },
    site: { owner: "ZorionTen", name: "ZeeX-Launcher-Page", branch: "main" }
  };

  function configure(next) {
    if (!next) return state;
    if (typeof next.token === "string") state.token = next.token.trim();
    if (next.source) state.source = { owner: next.source.owner, name: next.source.name };
    if (next.site) {
      state.site = {
        owner: next.site.owner,
        name: next.site.name,
        branch: next.site.branch || "main"
      };
    }
    return state;
  }

  function repoPath(repo) {
    return "/repos/" + encodeURIComponent(repo.owner) + "/" + encodeURIComponent(repo.name);
  }

  function headers(extra) {
    var out = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (state.token) out.Authorization = "Bearer " + state.token;
    return Object.assign(out, extra || {});
  }

  function asJson(res) {
    return res.text().then(function (text) {
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (err) { data = { message: text }; }
      if (!res.ok) {
        var message = (data && data.message) || ("HTTP " + res.status);
        var error = new Error(message);
        error.status = res.status;
        error.data = data;
        throw error;
      }
      return data;
    });
  }

  function json(path, options) {
    return fetch(API + path, Object.assign({ headers: headers() }, options || {})).then(asJson);
  }

  function whoami() {
    return json("/user");
  }

  function listRepos() {
    return json("/user/repos?per_page=100&sort=updated");
  }

  /* ---------------------------------------------------------- releases */
  function listReleases(repo, perPage) {
    return json(repoPath(repo) + "/releases?per_page=" + (perPage || 15));
  }

  function getRelease(repo, id) {
    return json(repoPath(repo) + "/releases/" + id);
  }

  function createRelease(repo, payload) {
    return json(repoPath(repo) + "/releases", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  function updateRelease(repo, id, payload) {
    return json(repoPath(repo) + "/releases/" + id, {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  }

  /* Uploads one asset. XHR so the panel can show progress. */
  function uploadAsset(repo, releaseId, file, onProgress) {
    return new Promise(function (resolve, reject) {
      var url = UPLOADS + repoPath(repo) + "/releases/" + releaseId + "/assets?name=" +
        encodeURIComponent(file.name) + "&label=" + encodeURIComponent("ZeeX build");

      var xhr = new XMLHttpRequest();
      xhr.open("POST", url, true);
      xhr.setRequestHeader("Authorization", "Bearer " + state.token);
      xhr.setRequestHeader("Accept", "application/vnd.github+json");
      xhr.setRequestHeader("X-GitHub-Api-Version", "2022-11-28");
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");

      xhr.upload.onprogress = function (event) {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = function () {
        var data = null;
        try { data = JSON.parse(xhr.responseText || "null"); } catch (err) { data = null; }
        if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
        var error = new Error((data && data.message) || ("HTTP " + xhr.status));
        error.status = xhr.status;
        error.data = data;
        reject(error);
      };
      xhr.onerror = function () { reject(new Error("Network error during upload")); };
      xhr.send(file);
    });
  }

  /* Asset upload through the local helper, because uploads.github.com sends no
     CORS headers and a browser cannot call it directly. */
  function helperHealth(proxy) {
    return fetch(proxy.replace(/\/+$/, "") + "/api/health", { cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error("HTTP " + res.status)); });
  }

  function uploadViaHelper(proxy, repo, releaseId, file, onProgress) {
    return new Promise(function (resolve, reject) {
      var query = "?owner=" + encodeURIComponent(repo.owner) +
        "&repo=" + encodeURIComponent(repo.name) +
        "&release=" + encodeURIComponent(releaseId) +
        "&name=" + encodeURIComponent(file.name);

      var xhr = new XMLHttpRequest();
      xhr.open("POST", proxy.replace(/\/+$/, "") + "/api/upload" + query, true);
      xhr.setRequestHeader("Authorization", "Bearer " + state.token);
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");

      xhr.upload.onprogress = function (event) {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = function () {
        var data = null;
        try { data = JSON.parse(xhr.responseText || "null"); } catch (err) { data = null; }
        if (xhr.status >= 200 && xhr.status < 300 && data) return resolve(data);
        var error = new Error((data && data.message) || ("Helper HTTP " + xhr.status));
        error.status = xhr.status;
        error.data = data;
        reject(error);
      };
      xhr.onerror = function () { reject(new Error("Helper offline — run node tools/release-server.mjs")); };
      xhr.send(file);
    });
  }

  function helperDeploy(proxy, domain) {
    return fetch(proxy.replace(/\/+$/, "") + "/api/deploy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain: domain })
    }).then(asJson);
  }

  function deleteAsset(repo, assetId) {
    return fetch(API + repoPath(repo) + "/releases/assets/" + assetId, {
      method: "DELETE",
      headers: headers()
    }).then(function (res) {
      if (!res.ok && res.status !== 204) throw new Error("HTTP " + res.status);
      return true;
    });
  }

  /* ---------------------------------------------------------- contents */
  function getFile(repo, path, ref) {
    var url = repoPath(repo) + "/contents/" + path.split("/").map(encodeURIComponent).join("/");
    if (ref) url += "?ref=" + encodeURIComponent(ref);
    return json(url).then(function (data) {
      return {
        sha: data.sha,
        text: data.content ? decodeBase64Utf8(data.content) : "",
        data: data
      };
    });
  }

  function putFile(repo, path, text, message, sha, branch) {
    var body = {
      message: message,
      content: encodeBase64Utf8(text),
      branch: branch || state.site.branch || "main"
    };
    if (sha) body.sha = sha;
    return json(repoPath(repo) + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), {
      method: "PUT",
      body: JSON.stringify(body)
    });
  }

  /* ---------------------------------------------------------- helpers */
  function encodeBase64Utf8(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    for (var i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function decodeBase64Utf8(base64) {
    var clean = String(base64 || "").replace(/\s/g, "");
    var binary = atob(clean);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function sha256(file) {
    if (!window.crypto || !window.crypto.subtle) {
      return Promise.reject(new Error("SHA-256 needs a secure context (https or localhost)"));
    }
    return file.arrayBuffer().then(function (buffer) {
      return window.crypto.subtle.digest("SHA-256", buffer);
    }).then(function (digest) {
      return Array.prototype.map.call(new Uint8Array(digest), function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("");
    });
  }

  window.ZeeXApi = {
    configure: configure,
    state: state,
    whoami: whoami,
    listRepos: listRepos,
    listReleases: listReleases,
    getRelease: getRelease,
    createRelease: createRelease,
    updateRelease: updateRelease,
    uploadAsset: uploadAsset,
    uploadViaHelper: uploadViaHelper,
    helperHealth: helperHealth,
    helperDeploy: helperDeploy,
    deleteAsset: deleteAsset,
    getFile: getFile,
    putFile: putFile,
    encodeBase64Utf8: encodeBase64Utf8,
    decodeBase64Utf8: decodeBase64Utf8,
    sha256: sha256
  };
})();
