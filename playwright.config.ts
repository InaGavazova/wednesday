import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.TEST_PORT || 4710); // the next three ports are used too
export default defineConfig({
  testDir: 'tests',
  timeout: 30_000,
  workers: 1,
  use: { baseURL: `http://127.0.0.1:${PORT}`, headless: true },
  webServer: {
    command: `rm -rf data/test.db* data/test-uploads && npm run build && SEED_TEST_USERS=1 COOKIE_SECURE=0 ECB_USD_RATE=1.08 DB_FILE=data/test.db UPLOAD_DIR=data/test-uploads PORT=${PORT} npx tsx src/server/index.ts`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
