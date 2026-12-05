#!/usr/bin/env node
/* ZeeX release helper.
 *
 * Two things a static admin page cannot do from the browser:
 *   1. POST a build to uploads.github.com (that host sends no CORS headers).
 *   2. Run the surge deploy.
 *
 *   node tools/release-server.mjs            # http://127.0.0.1:8787
 *   PORT=9000 node tools/release-server.mjs
 *
 * The GitHub token travels in the Authorization header of each request and is
 * never written to disk here. The server binds to loopback only.
 */
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const PORT = Number(process.env.PORT || 8787);
const HOST = "127.0.0.1";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_UPLOAD = 512 * 1024 * 1024;

const ALLOWED_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$|^https:\/\/([a-z0-9-]+\.)*surge\.sh$/i;

function cors(req, res) {
  const origin = req.headers.origin || "";
  if (ALLOWED_ORIGIN.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Access-Control-Max-Age", "600");
}

function send(res, status, body, type = "application/json") {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
  res.end(text);
}

function readBody(req, limit = MAX_UPLOAD) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error("Body larger than " + Math.round(limit / 1024 / 1024) + " MB"));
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

async function uploadAsset(req, res, url) {
  const auth = req.headers.authorization || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return send(res, 401, { message: "Authorization: Bearer <token> required" });

  const owner = url.searchParams.get("owner");
  const repo = url.searchParams.get("repo");
  const release = url.searchParams.get("release");
  const name = url.searchParams.get("name");
  if (!owner || !repo || !release || !name) {
    return send(res, 400, { message: "owner, repo, release and name are required" });
  }

  const target = "https://uploads.github.com/repos/" + encodeURIComponent(owner) + "/" +
    encodeURIComponent(repo) + "/releases/" + encodeURIComponent(release) +
    "/assets?name=" + encodeURIComponent(name);

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    return send(res, 413, { message: error.message });
  }

  console.log(`[upload] ${owner}/${repo} release ${release} <- ${name} (${(body.length / 1048576).toFixed(1)} MB)`);

  try {
    const upstream = await fetch(target, {
      method: "POST",
      headers: {
        Authorization: auth,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": req.headers["content-type"] || "application/octet-stream",
        "Content-Length": String(body.length)
      },
      body
    });

    const text = await upstream.text();
    let data;
    try { data = JSON.parse(text); } catch (error) { data = { message: text || "GitHub returned no body" }; }

    console.log(`[upload] HTTP ${upstream.status}${data.name ? " " + data.name : ""}`);
    return send(res, upstream.status, data);
  } catch (error) {
    console.error("[upload] failed:", error.message);
    return send(res, 502, { message: "GitHub upload failed: " + error.message });
  }
}

function deploy(res, domain) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain || "")) {
    return send(res, 400, { message: "A surge domain is required, e.g. zeex.surge.sh" });
  }

  console.log(`[deploy] npx surge ${ROOT} ${domain}`);
  const child = spawn("npx", ["--yes", "surge", ROOT, domain], {
    cwd: ROOT,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"]
  });

  let output = "";
  let settled = false;

  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    child.kill("SIGTERM");
    send(res, 504, {
      message: "surge did not finish in 10 minutes. Run `npx surge login` once, then retry.",
      output
    });
  }, 10 * 60 * 1000);

  child.stdout.on("data", (chunk) => { output += chunk.toString(); });
  child.stderr.on("data", (chunk) => { output += chunk.toString(); });

  child.on("error", (error) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    send(res, 500, { message: "Could not run npx surge: " + error.message, output });
  });

  child.on("close", (code) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    const url = "https://" + domain;
    if (code === 0) {
      console.log("[deploy] done:", url);
      return send(res, 200, { ok: true, url, output: output.slice(-4000) });
    }
    console.error("[deploy] exit code", code);
    return send(res, 500, {
      message: "surge exited with code " + code + (output.includes("login") ? " — run `npx surge login` once in a terminal." : ""),
      output: output.slice(-4000)
    });
  });
}

const server = http.createServer(async (req, res) => {
  cors(req, res);

  if (!hostOk(req)) return send(res, 403, { message: "Loopback only" });
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  const url = new URL(req.url || "/", "http://" + HOST + ":" + PORT);

  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, { ok: true, root: ROOT, uploads: true, surge: true, port: PORT });
  }

  if (req.method === "POST" && url.pathname === "/api/upload") {
    return uploadAsset(req, res, url);
  }

  if (req.method === "POST" && url.pathname === "/api/deploy") {
    let payload = {};
    try {
      const raw = await readBody(req, 64 * 1024);
      payload = raw.length ? JSON.parse(raw.toString()) : {};
    } catch (error) {
      return send(res, 400, { message: "Bad JSON body" });
    }
    return deploy(res, String(payload.domain || process.env.SURGE_DOMAIN || ""));
  }

  return send(res, 404, { message: "Unknown endpoint" });
});

server.listen(PORT, HOST, () => {
  console.log("");
  console.log("  ZeeX release helper");
  console.log("  http://" + HOST + ":" + PORT);
  console.log("  folder: " + ROOT);
  console.log("");
  console.log("  Uploads forward to uploads.github.com with the browser's token.");
  console.log("  Deploy runs: npx surge <folder> <domain>");
  console.log("  Stop with Ctrl+C.");
  console.log("");
});

server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE"
    ? `Port ${PORT} is busy. Try: PORT=${PORT + 1} node tools/release-server.mjs`
    : error.message);
  process.exit(1);
});
