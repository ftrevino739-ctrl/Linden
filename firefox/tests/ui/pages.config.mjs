import { defineConfig } from "@playwright/test";

const publishedBaseURL = process.env.LINDEN_PAGES_BASE_URL?.trim();

export default defineConfig({
  testDir: ".",
  testMatch: "**/pages-search.spec.mjs",
  outputDir: "test-results-pages",
  reporter: [["list"], ["html", { outputFolder: "playwright-report-pages", open: "never" }]],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    browserName: "firefox",
    baseURL: publishedBaseURL || "http://127.0.0.1:4174/",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure"
  },
  ...(publishedBaseURL ? {} : {
    webServer: {
      command: "python3 -m http.server 4174 --bind 127.0.0.1 --directory ../../../web-demo",
      url: "http://127.0.0.1:4174/",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000
    }
  })
});
