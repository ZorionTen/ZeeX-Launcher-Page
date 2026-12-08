# ZeeX — product page

Static single page for **ZeeX — VI Launcher**, themed after the launcher's own panel. It reads the
public GitHub releases of `ZorionTen/ZeeX-Launcher` and serves the latest `ZLauncher.exe` directly —
no backend, no build step, no helper.

Live: https://zeex.surge.sh · publish: https://github.com/ZorionTen/ZeeX-Launcher/releases

```
index.html             home: download, features, FPS chart, install, changelog teaser
performance.html       full measurements, stats, change list, bigger chart
versions.html          top 10 releases as collapsible cards
admin.html             how to publish (links to GitHub releases)
404.html
assets/styles.css      theme lifted from the launcher
assets/launcher.png    real launcher screenshot used in the hero
assets/releases.js     shared GitHub release loading + markdown-ish notes
assets/site.js         latest release -> download button + hero meta
assets/versions.js     versions page cards
assets/perf-data.js    measurements mirrored from docs/perf-history.md
assets/chart.js        inline SVG FPS chart: peak / avg / 1% low, one gradient each
assets/performance.js  stats, measurements table, change list
assets/config.js       repo name, releases page, cache TTL
```

## Publishing a release

Nothing to deploy. On GitHub:

1. Draft a release on `ZorionTen/ZeeX-Launcher` with tag `vX.Y.Z`.
2. Attach `ZeeX-Launcher-Setup-X.Y.Z.exe` and `ZLauncher.exe`.
3. Paste notes — one bullet per line.

The page fetches `https://api.github.com/repos/ZorionTen/ZeeX-Launcher/releases`, takes the newest
non-draft release, and exposes both builds: installer (`*Setup*.exe`) and portable (`ZLauncher.exe`).
The list is cached in `sessionStorage` for ten minutes. Unauthenticated API calls are limited to 60/hour per visitor IP; the cache keeps
normal browsing under that. If the API is unavailable, the page falls back to the last cached list,
then to the GitHub releases page.

## Performance data

`assets/perf-data.js` is a mirror of the engine repo's `docs/perf-history.md` (fixed two-lap route,
RTX 3060 / Ryzen 7 9700X). Update it when a new row is added there; the home chart and the
performance page both read it. `max_fps` is an estimate mirrored from the p90 spread (the
run logs behind the early rows are gone); 1% low is `1000 / p99`. The 360p → 720p scene change on 6 Dec is marked on the chart and in
the table, so rows are not compared across it.

## Preview

```sh
python3 -m http.server 8000    # http://127.0.0.1:8000/
```

`file://` will not work — `site.js` fetches the GitHub API.

## Deploy (page changes only, not releases)

```sh
npx surge . zeex.surge.sh
```

`.surgeignore` keeps `.env` and dev files off the CDN.

## Notes

- The app repo was made public, so release assets are reachable by visitors; the page never links to
  the build system or source files directly.
- `admin.html` is just two GitHub links, `noindex`, and blocked in `robots.txt`.
- Theme colours: `#04080d` background, `#22b8ff` accent, `#16324a` borders, Segoe UI / Cascadia Mono.
