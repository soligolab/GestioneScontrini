import { avviaPocketBase } from './pocketbase';

export default async function globalSetup() {
	const ferma = await avviaPocketBase();
	return ferma; // Playwright lo chiama come teardown
}
