import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests',timeout:120000,fullyParallel:false,workers:1,use:{baseURL:process.env.BASE_URL||'http://localhost:4173',headless:true,acceptDownloads:true},webServer:process.env.BASE_URL?undefined:{command:'npm run preview -- --host 127.0.0.1',port:4173,reuseExistingServer:!process.env.CI},reporter:'list'});
