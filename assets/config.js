/* Site configuration. Edit these values, then deploy. */
window.ZEEX_CONFIG = {
  version: "1.0.0",

  // Public repository that holds releases.json and the published builds.
  // The app source repo can stay private; only this small metadata repo needs to be public.
  siteRepo: {
    owner: "ZorionTen",
    name: "ZeeX-Launcher-Page",
    branch: "main"
  },

  // Private source repository. The admin panel can read its releases with a
  // fine-grained token; the public page never touches it.
  sourceRepo: {
    owner: "ZorionTen",
    name: "ZeeX-Launcher"
  },

  releasesFile: "releases.json",

  // Where the public page looks for releases.json. Leave empty to use the copy
  // deployed beside the page (simple, needs a surge deploy after each publish).
  // Set it to raw.githubusercontent.com/... to publish straight from GitHub.
  remoteReleases: "https://raw.githubusercontent.com/ZorionTen/ZeeX-Launcher-Page/main/releases.json",

  // Fallback download location for a build copied into this folder by hand.
  downloadsPath: "downloads/",
  fallbackAsset: "ZLauncher.exe"
};

/* Local release helper (tools/release-server.mjs). Browsers cannot upload release
   assets to uploads.github.com directly (no CORS), so the helper does that hop
   and can also run the surge deploy. Leave empty to skip the helper. */
window.ZEEX_CONFIG.uploadProxy = "http://127.0.0.1:8787";
