import { defineConfig } from "@playwright/test";

// Smoke-тесты графика: гоняются против статического экспорта out/ (npm run build c GITHUB_PAGES=true).
// Локально: npm run build (с env как в CI) → npm run test:smoke. В CI — шаг перед деплоем.
export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4173/trip-schedule-app/",
    viewport: { width: 1440, height: 900 },
    headless: true,
  },
  webServer: {
    command: "node scripts/serve-out.mjs",
    url: "http://127.0.0.1:4173/trip-schedule-app/",
    reuseExistingServer: !process.env.CI,
    timeout: 20_000,
  },
});
