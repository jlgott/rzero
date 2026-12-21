import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "*.spec.ts",
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: "list",
  use: { baseURL: "http://localhost:8080" },
  webServer: { command: "node serve.mjs", url: "http://localhost:8080", reuseExistingServer: false },
  projects: [
    { name: "phone", use: { browserName: "webkit", viewport: { width: 390, height: 844 } } },
    { name: "pc", use: { browserName: "chromium", viewport: { width: 1280, height: 800 } } },
  ],
});
