#!/usr/bin/env node
/* ZeeX release helper.
 *
 * One job: take a .exe + release notes from the admin page, then
 *   create/update the GitHub release -> upload the asset -> update releases.json -> deploy.
 *
 *   node --env-file=.env tools/release-server.mjs
 *
 * Needs in .env:
 *   GITHUB_TOKEN      fine-grained PAT, Contents + Releases write on the site repo
 *   SURGE_TOKEN       surge API token
 *   SURGE_DOMAIN      e.g. zeex.surge.sh
 *   GITHUB_REPO       optional, default ZorionTen/ZeeX-Launcher-Page
 *   GITHUB_BRANCH     optional, default main
 *
 * The server binds to loopback only. Tokens never reach the browser.
 */
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const PORT = Number(process.env.PORT || 8787);
const HOST = "127.0.0.1";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_UPLOAD = 512 * 1024 * 1024;

const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || "").trim();
const SURGE_TOKEN = (process.env.SURGE_TOKEN || "").trim();
const REPO = (process.env.GITHUB_REPO || "ZorionTen/ZeeX-Launcher-Page").trim();
const BRANCH = (process.env.GITHUB_BRANCH || "main").trim();
const RELEASES_FILE = (process.env.RELEASES_FILE || "releases.json").trim();
const DOMAIN = (process.env.SURGE_DOMAIN || "zeex.surge.sh").trim();
const DRY_RUN = process.env.DRY_RUN === "1";

const ALLOWED_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$|^https:\/\/([a-z0-9-]+\.)*surge\.sh$/i;

/* ---------------------------------------------------------------- http utils */
function cors(req, res) {
  const origin = req.headers.origin || "";
  if (ALLOWED_ORIGIN.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type, x-filename, x-notes");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Access-Control-Max-Age", "600");
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = MAX_UPLOAD) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error("Build is larger than " + Math.round(limit / 1048576) + " MB"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function hostOk(req) {
  const host = (req.headers.host || "").split(":")[0];
  return host === "127.0.0.1" || host === "localhost";
}

/* ---------------------------------------------------------------- github */
async function github(endpoint, options = {}) {
  const headers = {
    Authorization: "Bearer " + GITHUB_TOKEN,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (options.body) headers["Content-Type"] = "application/json";

  const res = await fetch("https://api.github.com" + endpoint, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (error) { data = { message: text }; }

  if (!res.ok) {
    const error = new Error((data && data.message) || "GitHub HTTP " + res.status);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

async function githubUpload(releaseId, assetName, buffer) {
  const res = await fetch(
    "https://uploads.github.com/repos/" + REPO + "/releases/" + releaseId +
      "/assets?name=" + encodeURIComponent(assetName),
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + GITHUB_TOKEN,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/octet-stream",
        "Content-Length": String(buffer.length)
      },
      body: buffer
    }
  );

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (error) { data = { message: text }; }

  if (!res.ok) {
    const error = new Error((data && data.message) || "Upload HTTP " + res.status);
    error.status = res.status;
    throw error;
  }
  return data;
}

/* ---------------------------------------------------------------- releases.json */
async function readReleases() {
  try {
    const file = await github("/repos/" + REPO + "/contents/" + RELEASES_FILE + "?ref=" + encodeURIComponent(BRANCH));
    const text = Buffer.from(file.content || "", "base64").toString("utf8");
    const data = JSON.parse(text || "{}");
    return { sha: file.sha, data };
  } catch (error) {
    if (error.status === 404) return { sha: "", data: { releases: [] } };
    throw error;
  }
}

async function writeReleases(text, sha, message) {
  const body = {
    message: message,
    content: Buffer.from(text, "utf8").toString("base64"),
    branch: BRANCH
  };
  if (sha) body.sha = sha;
  return github("/repos/" + REPO + "/contents/" + RELEASES_FILE, { method: "PUT", body });
}

/* ---------------------------------------------------------------- surge */
function readIgnore() {
  const defaults = [".git", "node_modules", "tools", ".env", ".env.local", ".surgeignore",
    "README.md", "package.json", "package-lock.json"];
  let extra = [];
  try {
    extra = readFileSync(path.join(ROOT, ".surgeignore"), "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));
  } catch (error) { /* optional */ }
  return Array.from(new Set(defaults.concat(extra)));
}

function tarball() {
  return new Promise((resolve, reject) => {
    const args = ["czf", "-", "-C", ROOT];
    readIgnore().forEach((entry) => {
      const clean = entry.replace(/^\.\//, "").replace(/\/+$/, "");
      args.push("--exclude", clean, "--exclude", "./" + clean);
    });
    args.push(".");

    const child = spawn("tar", args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    let errors = "";
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => { errors += chunk.toString(); });
    child.on("error", (error) => reject(new Error("Could not run tar: " + error.message)));
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error("tar exited " + code + ": " + errors.trim()));
      resolve(Buffer.concat(chunks));
    });
  });
}

async function deploySite() {
  if (!SURGE_TOKEN) throw new Error("SURGE_TOKEN is not set in .env");
  const body = await tarball();

  const res = await fetch("https://surge.surge.sh/" + encodeURIComponent(DOMAIN), {
    method: "PUT",
    headers: {
      Authorization: "Basic " + Buffer.from("token:" + SURGE_TOKEN).toString("base64"),
      "Content-Type": "application/gzip",
      Accept: "application/x-ndjson",
      version: "0.58.1"
    },
    body
  });

  const text = await res.text();
  const lines = text.split(/\r?\n/).filter(Boolean);
  let events = lines.map((line) => {
    try { return JSON.parse(line); } catch (error) { return { raw: line }; }
  });
  if (!events.some((event) => event && typeof event === "object" &&
    (event.type || event.msg || event.messages || event.message))) {
    try { events = [JSON.parse(text)]; } catch (error) { /* keep raw */ }
  }

  const info = events.find((event) => event.type === "info");
  const failure = events.find((event) => event.type === "error" || event.messages || event.message);

  if (!res.ok || failure) {
    const error = new Error((failure && (failure.message || (failure.messages || []).join("; "))) ||
      "surge refused the deploy (HTTP " + res.status + ")");
    error.status = res.status;
    throw error;
  }
  return "https://" + DOMAIN;
}

/* ---------------------------------------------------------------- publish */
function versionFromName(name) {
  const match = String(name).match(/\d+\.\d+\.\d+/);
  if (match) return match[0];
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return now.getUTCFullYear() + "." + pad(now.getUTCMonth() + 1) + "." + pad(now.getUTCDate());
}

async function publish({ name, buffer, notesText }) {
  if (!GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is not set in .env");

  const version = versionFromName(name);
  const tag = "v" + version;
  const notes = String(notesText || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean);
  if (!notes.length) notes.push("ZeeX " + version + ".");

  if (DRY_RUN) {
    console.log(`[dry-run] ${REPO} ${tag} ${name} ${buffer.length} bytes`);
    return { ok: true, dryRun: true, version, tag, site: "https://" + DOMAIN };
  }

  let release = null;
  try {
    release = await github("/repos/" + REPO + "/releases/tags/" + encodeURIComponent(tag));
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  if (release) {
    release = await github("/repos/" + REPO + "/releases/" + release.id, {
      method: "PATCH",
      body: { name: "ZeeX " + version, body: notes.join("\n"), draft: false }
    });
  } else {
    release = await github("/repos/" + REPO + "/releases", {
      method: "POST",
      body: {
        tag_name: tag,
        name: "ZeeX " + version,
        body: notes.join("\n"),
        draft: false,
        prerelease: false
      }
    });
  }

  const previous = (release.assets || []).find((asset) => asset.name === name);
  if (previous) {
    await github("/repos/" + REPO + "/releases/assets/" + previous.id, { method: "DELETE" });
  }

  const asset = await githubUpload(release.id, name, buffer);

  const current = await readReleases();
  const list = Array.isArray(current.data) ? current.data : (current.data.releases || []);
  const entry = {
    version: version,
    tag: tag,
    channel: "stable",
    date: new Date().toISOString().slice(0, 10),
    size: buffer.length,
    sha256: "",
    url: asset.browser_download_url,
    notes: notes,
    sourceUrl: release.html_url || ""
  };
  const merged = [entry].concat(list.filter((item) => item.version !== version)).slice(0, 30);
  const payload = {
    updated: new Date().toISOString(),
    latest: merged[0].version,
    releases: merged
  };

  await writeReleases(JSON.stringify(payload, null, 2) + "\n", current.sha, "release: " + version);
  const site = await deploySite();

  return { ok: true, version: version, tag: tag, download: asset.browser_download_url, site: site };
}

/* ---------------------------------------------------------------- server */
const server = http.createServer(async (req, res) => {
  cors(req, res);

  if (!hostOk(req)) return send(res, 403, { message: "Loopback only" });
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  const url = new URL(req.url || "/", "http://" + HOST + ":" + PORT);

  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, {
      ok: true,
      repo: REPO,
      domain: DOMAIN,
      github: Boolean(GITHUB_TOKEN),
      surge: Boolean(SURGE_TOKEN),
      dryRun: DRY_RUN
    });
  }

  if (req.method === "POST" && url.pathname === "/api/release") {
    if (!GITHUB_TOKEN) return send(res, 400, { message: "GITHUB_TOKEN is not set in .env" });

    const name = (req.headers["x-filename"] || "ZLauncher.exe").toString();
    const notesText = Buffer.from((req.headers["x-notes"] || "").toString(), "base64").toString("utf8");

    if (!/\.exe$/i.test(name)) return send(res, 400, { message: "Only .exe builds are accepted" });

    let buffer;
    try {
      buffer = await readBody(req);
    } catch (error) {
      return send(res, 413, { message: error.message });
    }
    if (!buffer.length) return send(res, 400, { message: "The upload was empty" });

    console.log(`[release] ${name} ${(buffer.length / 1048576).toFixed(1)} MB`);
    try {
      const result = await publish({ name, buffer, notesText });
      console.log(`[release] published ${result.tag}`);
      return send(res, 200, result);
    } catch (error) {
      console.error("[release] failed:", error.message);
      return send(res, error.status && error.status >= 400 && error.status < 500 ? error.status : 500, {
        message: error.message
      });
    }
  }

  return send(res, 404, { message: "Unknown endpoint" });
});

server.listen(PORT, HOST, () => {
  console.log("");
  console.log("  ZeeX release helper  ·  http://" + HOST + ":" + PORT);
  console.log("  repo:   " + REPO + " (" + BRANCH + ")");
  console.log("  site:   https://" + DOMAIN);
  console.log("  github: " + (GITHUB_TOKEN ? "token set" : "MISSING GITHUB_TOKEN"));
  console.log("  surge:  " + (SURGE_TOKEN ? "token set" : "MISSING SURGE_TOKEN"));
  if (DRY_RUN) console.log("  DRY_RUN=1 — nothing will be published");
  console.log("");
});

server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE"
    ? `Port ${PORT} busy. Try: PORT=${PORT + 1} node --env-file=.env tools/release-server.mjs`
    : error.message);
  process.exit(1);
});
