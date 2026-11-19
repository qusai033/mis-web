import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const baseURL = 'http://127.0.0.1:4175';
export default defineConfig({
  testDir: '.',
  outputDir: fileURLToPath(new URL('../../test-results/', import.meta.url)),
  timeout: 30000,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4175 --strictPort',
    cwd: root,
    url: baseURL,
  },
  projects: [
    {name:'phone-360x640',use:{viewport:{width:360,height:640},isMobile:true,hasTouch:true}},
    {name:'tablet-768x1024',use:{viewport:{width:768,height:1024},isMobile:true,hasTouch:true}},
    {name:'desktop-1366x900',use:{viewport:{width:1366,height:900}}},
  ],
});
