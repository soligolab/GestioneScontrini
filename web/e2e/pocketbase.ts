// Avvia un PocketBase temporaneo (schema del repo + utente di prova) per i test end-to-end.
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PB_PORT = 8097;
export const PB_URL = `http://127.0.0.1:${PB_PORT}`;
export const UTENTE = {
	email: 'prova@example.test',
	password: 'password-di-prova-123',
	name: 'Prova'
};
/** un secondo familiare, per provare il database condiviso */
export const UTENTE2 = {
	email: 'bruno@example.test',
	password: 'password-di-bruno-123',
	name: 'Bruno'
};
/** account per le prove sulla lingua (una per progetto): cambiarla non disturba gli altri test */
export const utenteLingua = (progetto: string) => ({
	email: `lingua-${progetto}@example.test`,
	password: 'password-lingua-123',
	name: `Lingua ${progetto}`
});
const ADMIN = { email: 'admin@example.test', password: 'admin-password-123' };

const SERVER_DIR = join(import.meta.dirname, '..', '..', 'server');

export async function avviaPocketBase(): Promise<() => void> {
	const dir = mkdtempSync(join(tmpdir(), 'gs-e2e-'));
	const pb = join(SERVER_DIR, 'pocketbase');
	const comuni = [
		'--dir',
		join(dir, 'pb_data'),
		'--migrationsDir',
		join(SERVER_DIR, 'pb_migrations'),
		'--hooksDir',
		join(SERVER_DIR, 'pb_hooks')
	];
	execFileSync(join(SERVER_DIR, 'fetch-pocketbase.sh'), { stdio: 'ignore' });
	execFileSync(pb, ['superuser', 'upsert', ADMIN.email, ADMIN.password, ...comuni], {
		stdio: 'ignore'
	});
	const proc: ChildProcess = spawn(pb, ['serve', '--http', `127.0.0.1:${PB_PORT}`, ...comuni], {
		stdio: 'ignore'
	});
	for (let i = 0; i < 100; i++) {
		try {
			if ((await fetch(`${PB_URL}/api/health`)).ok) break;
		} catch {
			/* non ancora pronto */
		}
		await new Promise((r) => setTimeout(r, 100));
	}
	const auth = await fetch(`${PB_URL}/api/collections/_superusers/auth-with-password`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ identity: ADMIN.email, password: ADMIN.password })
	}).then((r) => r.json() as Promise<{ token: string }>);
	for (const u of [UTENTE, UTENTE2, utenteLingua('telefono'), utenteLingua('desktop')]) {
		const res = await fetch(`${PB_URL}/api/collections/users/records`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: auth.token },
			body: JSON.stringify({ ...u, passwordConfirm: u.password, lingua: 'it' })
		});
		if (!res.ok) throw new Error(`creazione utente di prova: ${res.status} ${await res.text()}`);
	}
	return () => {
		proc.kill();
		rmSync(dir, { recursive: true, force: true });
	};
}
