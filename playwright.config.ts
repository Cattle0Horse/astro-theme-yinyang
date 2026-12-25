import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests/browser",
  // Cap concurrent Chromium launches to match CI and reduce Windows cold-launch pipe hangs under memory pressure.
  workers: 2,
  use: {
    baseURL: "http://127.0.0.1:4382",
    browserName: "chromium",
    // Fail fast instead of waiting 180s if a headless shell launch deadlocks before CDP handshake.
    launchOptions: { timeout: 30_000 }
  },
  webServer: { command: "pnpm preview --ignore-lock --host 127.0.0.1 --port 4382", url: "http://127.0.0.1:4382", reuseExistingServer: false }
})
