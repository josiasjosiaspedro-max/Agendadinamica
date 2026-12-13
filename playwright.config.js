import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(),'fluyr-browser-'))
export default defineConfig({
  testDir:'tests/browser',
  workers:1,
  use:{ baseURL:'http://localhost:3144',browserName:'chromium',launchOptions:process.env.CHROMIUM_PATH ? { executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox'] } : {},screenshot:'only-on-failure' },
  webServer:{ command:'node server/index.mjs',env:{PORT:'3144',DATA_DIR:data,PUBLIC_ORIGIN:'',SMTP_URL:''},url:'http://localhost:3144',reuseExistingServer:false },
})
