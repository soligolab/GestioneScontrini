import { defineConfig, devices } from '@playwright/test';
import { PB_URL } from './e2e/pocketbase';

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	globalSetup: './e2e/global-setup.ts',
	use: { baseURL: 'http://localhost:4173', locale: 'it-IT' },
	projects: [
		{ name: 'telefono', use: { ...devices['Pixel 7'] } },
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }
	],
	webServer: {
		command: 'pnpm build && pnpm preview --port 4173 --strictPort',
		port: 4173,
		env: { PB_URL },
		reuseExistingServer: false
	}
});
