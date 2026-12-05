import { pb } from './pb';
import type { Utente } from './types';

/** Stato reattivo dell'accesso, allineato all'authStore di PocketBase. */
class Auth {
	user = $state<Utente | null>(pb.authStore.isValid ? (pb.authStore.record as Utente) : null);

	constructor() {
		pb.authStore.onChange(() => {
			this.user = pb.authStore.isValid ? (pb.authStore.record as Utente) : null;
		});
	}

	get loggedIn() {
		return this.user !== null;
	}

	async login(email: string, password: string) {
		await pb.collection('users').authWithPassword(email, password);
	}

	logout() {
		pb.authStore.clear();
	}

	/** Rinnova il token all'avvio; se non è più valido esce. */
	async refresh() {
		if (!pb.authStore.isValid) return;
		try {
			await pb.collection('users').authRefresh();
		} catch {
			pb.authStore.clear();
		}
	}
}

export const auth = new Auth();
