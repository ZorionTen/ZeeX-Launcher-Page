# ZeeX — product page + release admin

Static single-page site for **ZeeX — VI Launcher**, themed after the app's own panel
(`src/styles.css` in `ZorionTen/ZeeX-Launcher`). Plain HTML/CSS/JS, no build step, meant for
[surge.sh](https://surge.sh).

```
index.html                 product page (download, features, install, changelog)
admin.html                 release admin
404.html
releases.json              published releases the page reads
assets/styles.css          theme lifted from the launcher
assets/site.js             download + changelog rendering
assets/admin.js            admin workflow
assets/api.js              GitHub REST client
assets/config.js           repo names, paths, helper URL
tools/release-server.mjs   local helper: asset upload + surge deploy
downloads/                 optional hand-copied ZLauncher.exe
```

## Preview

```sh
python3 -m http.server 8000
# open http://127.0.0.1:8000/
```

`file://` will not work — `site.js` fetches `releases.json`.

## Deploy

```sh
npx surge . zeex.surge.sh
```

The first run asks for an email/password (creates the surge account). Later runs are one command.
The deploy command shown in the admin panel defaults to `npx surge . zeex.surge.sh`; edit that field
(and the command above) if your domain differs, or set `SURGE_DOMAIN` for the helper.

## Publishing a release

The app repo is private, so nothing is pulled automatically by visitors. Upload is manual.

1. **Build** the launcher: `npm run dist` in the app repo → `dist/ZLauncher.exe`.
2. Open `admin.html`.
3. Paste a **fine-grained GitHub token** with:
   - `Contents: read & write` on the public site repo (`releases.json`),
   - `Releases: read & write` on the public site repo (asset upload),
   - `Releases: read & write` on the private source repo (optional, to import tags/notes).
4. Fill version, tag, date and notes. Drop the `.exe` — size and SHA-256 are computed in the browser.
5. **Create release** → creates the GitHub release in the public site repo, then **Upload build**
   → attaches the file. The download URL is filled with GitHub's public asset URL.
6. **Publish releases.json** → commits `releases.json` to the public site repo.
7. **Deploy with helper** (or `npx surge . <domain>`).

The token lives in this browser's `localStorage` and is only sent to GitHub and to the local
helper. It is never written into the site.

### Why the helper exists

`uploads.github.com` does not send CORS headers, so a browser cannot POST a release asset to it.
`tools/release-server.mjs` (Node 18+, no dependencies) makes that hop and can run the surge deploy:

```sh
node tools/release-server.mjs          # http://127.0.0.1:8787
PORT=9000 node tools/release-server.mjs
SURGE_TOKEN=… node tools/release-server.mjs   # deploy through the surge API
node --env-file=.env tools/release-server.mjs # or keep the token in .env (gitignored)
```

It binds to `127.0.0.1` only and accepts browser origins from localhost and `*.surge.sh`.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | GET | `{ ok, root, deploy: "api" \| "cli" }` |
| `/api/upload?owner=&repo=&release=&name=` | POST | Forwards the raw body + `Authorization: Bearer <token>` to the GitHub release asset API |
| `/api/deploy` | POST | `{ "domain": "zeex.surge.sh" }` → surge API when `SURGE_TOKEN` is set, otherwise `npx surge <folder> <domain>` |

Without the helper the admin still edits and publishes `releases.json`; only the binary upload and
one-click deploy need it.

### Surge token (API authentication)

The API replaces the CLI login: HTTP Basic with username `token` and your API token as the password.
Mint one once (valid three years) and keep it outside the repo:

```sh
curl -X POST https://surge.surge.sh/token -u you@example.com:password
# then
printf 'SURGE_TOKEN=%s\nSURGE_DOMAIN=zeex.surge.sh\n' 'TOKEN_FROM_ABOVE' >> .env
```

The helper deploys with `PUT https://surge.surge.sh/<domain>`, `Content-Type: application/gzip`,
`Accept: application/x-ndjson`, sending the folder as a tarball (same thing the CLI does). No
`~/.netrc`, no interactive login. A scoped token (`"scope": ["zeex.surge.sh"]`) is enough.

Password authentication is also supported by surge, but needs an MFA step on accounts with 2FA, so
the token route is the one to automate. Accounts created through the API are unverified: their
`*.surge.sh` domains stop serving after 90 minutes until the email is verified.

## Live updates without a deploy

By default the page reads the deployed `releases.json`, so publishing metadata needs a surge deploy.
To skip that, point the public page at the raw file in the site repo:

```js
// assets/config.js
remoteReleases: "https://raw.githubusercontent.com/ZorionTen/ZeeX-Launcher-Page/main/releases.json"
```

Then **Publish releases.json** is enough; GitHub serves the new file in about a minute.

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
      "sha256": "…",
      "url": "https://github.com/…/ZLauncher.exe",
      "notes": ["one line per bullet"],
      "sourceUrl": "https://github.com/ZorionTen/ZeeX-Launcher/releases/tag/v1.0.0"
    }
  ]
}
```

Newest first. `url` may also be a site-relative path such as `downloads/ZLauncher.exe` when the
build is copied into the deploy folder by hand.

## Notes

- The site never links to the private source repository's assets; only the public site repo is
  reachable by visitors.
- `admin.html` is `noindex` and blocked in `robots.txt`, but it is a static page — the token is the
  only thing protecting it, so treat the token as the credential and revoke it when done.
- Brand colours and component styles come from the launcher's `styles.css` (`#04080d` background,
  `#22b8ff` accent, `#16324a` borders, Segoe UI / Cascadia Mono).
