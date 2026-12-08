/* Bundled fallback for the performance page. The live copy is fetched from
   https://raw.githubusercontent.com/ZorionTen/ZeeX-Launcher/main/docs/perf-data.json
   (see perf-source.js). Keep this file in sync with that JSON. */
window.ZEEX_PERF = {
  schema: 1,
  updated: "2026-12-08T10:45:12Z",
  rig: "RTX 3060 12 GB · Ryzen 7 9700X · 32 GB @ 5200",
  method: "Fixed route (Home → across the ocean and back), 2 laps, gameplay ticks only, medians from the 5 s frame lines.",
  source: "docs/perf-history.md",
  sceneNote: "Scene 360p → 720p on 6 Dec — rows before and after are not directly comparable.",

  rows: [
    {
      date: "2026-12-04", name: "Victory (pre-rebase)", build: "victory", label: "old tree",
      scene: "360p", config: "S/1080p/ultraperf/30/fg0",
      max_fps: 26.7, max_fps_measured: true,
      fps: 12.9, median_ms: 77.4, p90_ms: 108.2, p99_ms: 285.0,
      draws: 5779, prep_ms: 61.2, copies_ms: 31.4, copies_mb: 60.3, copyback_ms: 23.5, gpu_ms: 4.0
    },
    {
      date: "2026-12-05", name: "Darner — no ReBAR", build: "darner-norebar", label: "ReBAR off",
      scene: "360p", config: "S/1080p/ultraperf/30/fg0",
      max_fps: null,
      fps: 14.4, median_ms: 69.3, p90_ms: 85.2, p99_ms: 176.1,
      draws: 7126, prep_ms: 45.7, copies_ms: 16.8, copies_mb: 53.3, copyback_ms: 14.6, gpu_ms: 1.1
    },
    {
      date: "2026-12-05", name: "Darner — ReBAR", build: "darner-rebar", label: "ReBAR on",
      scene: "360p", config: "S/1080p/ultraperf/30/fg0",
      max_fps: null,
      fps: 16.2, median_ms: 61.9, p90_ms: 70.8, p99_ms: 104.5,
      draws: 7290, prep_ms: 26.8, copies_ms: 10.9, copies_mb: 38.4, copyback_ms: 9.0, gpu_ms: 7.9
    },
    {
      date: "2026-12-06", name: "Darner — 720p scene", build: "darner-rebar-720p", label: "720p",
      scene: "720p", config: "S/1080p/quality/30/fg0",
      max_fps: null,
      fps: 14.3, median_ms: 70.0, p90_ms: 84.3, p99_ms: 112.7,
      draws: 7193, prep_ms: 33.0, copies_ms: 6.7, copies_mb: 43.4, copyback_ms: 9.6, gpu_ms: 9.7
    },
    {
      date: "2026-12-07", name: "larp eval", build: "larp-eval", label: "larp eval",
      scene: "720p", config: "S/1080p/quality/30/fg0",
      max_fps: null,
      fps: 17.1, median_ms: 58.3, p90_ms: 69.3, p99_ms: 83.2,
      draws: 7223, prep_ms: 7.2, copies_ms: 0.1, copies_mb: 0.3, copyback_ms: 0.1, gpu_ms: 1.3
    },
    {
      date: "2026-12-08", name: "larp promoted", build: "larp-promoted", label: "shipped",
      scene: "720p", config: "S/1080p/quality/30/fg0",
      max_fps: 22.6, max_fps_measured: true,
      fps: 16.8, median_ms: 59.4, p90_ms: 64.8, p99_ms: 77.5,
      draws: 6995, prep_ms: 8.6, copies_ms: 0.1, copies_mb: 0.3, copyback_ms: 0.1, gpu_ms: 1.3
    }
  ],

  changes: [
    { date: "2026-12-05", change: "Resizable BAR + Above 4G on", effect: "69.3 → 61.9 ms, p99 176 → 104" },
    { date: "2026-12-06", change: "360p → 720p scene (fidelity)", effect: "+11–20% frame time for 4× the pixels; the card becomes the busiest part" },
    { date: "2026-12-07", change: "Rebase onto larp (heapfeed, sparse, texheap, new present path)", effect: "70.0 → 58.3 ms at the same picture; copies 6.7 → 0.1 ms" },
    { date: "2026-12-08", change: "Promotion cleaned (no skip list, fullscreen, GPU profile)", effect: "Holds at 59.4 ms; missing textures gone with the skip list" }
  ]
};
