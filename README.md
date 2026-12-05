# ZeeX — product page + release upload

Static site for **ZeeX — VI Launcher**, themed after the launcher's own panel. Plain HTML/CSS/JS,
no build step, hosted on [surge.sh](https://surge.sh).

Live: https://zeex.surge.sh · admin: https://zeex.surge.sh/admin.html

```
index.html                 product page (download, features, install, changelog)
admin.html                 upload a build + release notes
404.html
releases.json              published releases the page reads
assets/styles.css          theme lifted from the launcher
assets/site.js             download button + changelog
assets/admin.js            the admin form
assets/config.js           repo names, paths
tools/release-server.mjs   local helper: GitHub release + upload + releases.json + deploy
downloads/                 optional hand-copied ZLauncher.exe
```

## Preview

```sh
python3 -m http.server 8000    # http://127.0.0.1:8000/
```

`file://` will not work — `site.js` fetches `releases.json`.

## Admin

The admin page has exactly two inputs: the `.exe` and the release notes. Pressing **Publish
release** creates the GitHub release, uploads the build, rewrites `releases.json` and deploys the
site — all done by the local helper. No token, repo field, or GitHub knowledge in the browser.

Set up `.env` once (copy `.env.example`):

| Variable | Purpose |
| --- | --- |
| `GITHUB_TOKEN` | fine-grained PAT with **Contents: read & write** and **Releases: read & write** on the site repo |
| `GITHUB_REPO` | site repo, default `ZorionTen/ZeeX-Launcher-Page` |
| `GITHUB_BRANCH` | default `main` |
| `SURGE_TOKEN` | surge API token (`POST https://surge.surge.sh/token`, or `surge token`) |
| `SURGE_DOMAIN` | default `zeex.surge.sh` |
| `DRY_RUN` | `1` exercises the flow without publishing |

```sh
node --env-file=.env tools/release-server.mjs   # http://127.0.0.1:8787
```

Then open the admin page. The header shows `helper: ready · owner/repo`, or what is missing.

- **Version** is taken from the file name (`ZLauncher-1.0.1.exe` → `1.0.1`); without a semver it
  falls back to today's date as `YYYY.MM.DD`. Re-uploading the same version replaces its asset and
  notes instead of duplicating it.
- **Notes** are one line per bullet; blank lines are dropped.
- Only `.exe` uploads are accepted, up to 512 MB.

The helper binds to `127.0.0.1`, accepts browser origins from localhost and `*.surge.sh`, and keeps
both tokens server-side. It exposes:

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | GET | `{ repo, domain, github, surge, dryRun }` |
| `/api/release` | POST | Raw `.exe` body, `x-filename`, base64 `x-notes` → publishes everything |

### Why a helper at all

`uploads.github.com` sends no CORS headers, so a browser cannot attach an asset to a release. The
helper makes that hop, and also runs the surge deploy so one button covers the whole release. Keep
it running only while you publish.

## Deploying the site itself

The publish flow deploys automatically. For a manual deploy (HTML/CSS changes):

```sh
npx surge . zeex.surge.sh
```

or with the API token, no login file:

```sh
tar czf /tmp/site.tgz --exclude .env --exclude .git --exclude tools --exclude node_modules -C . .
curl -X PUT https://surge.surge.sh/zeex.surge.sh \
  -u "token:$SURGE_TOKEN" \
  -H "Content-Type: application/gzip" -H "Accept: application/x-ndjson" \
  --data-binary @/tmp/site.tgz
```

`.surgeignore` and the helper's tarball both exclude `.env` and `tools/`.

## releases.json

```json
{
  "updated": "2026-12-05T00:00:00.000Z",
  "latest": "1.0.0",
  "releases": [
    {
      "version": "1.0.0",
      "tag": "v1.0.0",
      "channel": "stable",
      "date": "2026-12-05",
      "size": 82534400,
      "sha256": "",
      "url": "https://github.com/…/releases/download/v1.0.0/ZLauncher.exe",
      "notes": ["one line per bullet"],
      "sourceUrl": "https://github.com/…/releases/tag/v1.0.0"
    }
  ]
}
```

Newest first. The helper writes this file and the page reads the deployed copy.

## Notes

- The app source repo stays private; visitors only ever see this repo's public release assets.
- `admin.html` is `noindex` and blocked in `robots.txt`, but it is a static page — the tokens on the
  helper are the real protection. Don't commit `.env`.
- Theme colours: `#04080d` background, `#22b8ff` accent, `#16324a` borders, Segoe UI / Cascadia Mono.
