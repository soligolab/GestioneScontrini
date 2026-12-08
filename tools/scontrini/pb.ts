// Accesso a PocketBase con un superuser: PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD e PB_URL (default locale).

export async function accedi() {
	const { PB_ADMIN_EMAIL: identity, PB_ADMIN_PASSWORD: password } = process.env;
	if (!identity || !password) return null;
	const url = (process.env.PB_URL ?? 'http://127.0.0.1:8090').replace(/\/$/, '');
	let token = '';
	async function chiedi<T>(metodo: string, percorso: string, corpo?: object): Promise<T> {
		const form = corpo instanceof FormData;
		const r = await fetch(url + '/api/' + percorso, {
			method: metodo,
			headers: {
				...(token && { Authorization: token }),
				...(corpo && !form && { 'Content-Type': 'application/json' })
			},
			body: form ? corpo : corpo && JSON.stringify(corpo)
		});
		const testo = await r.text();
		if (!r.ok) {
			// solo i nomi dei campi sbagliati: i valori sono dati di casa
			const campi = Object.keys((r.status === 400 && JSON.parse(testo).data) || {});
			throw new Error(
				`PocketBase ha risposto ${r.status} a ${metodo} ${percorso.split('?')[0]}${campi.length ? `, campi: ${campi.join(', ')}` : ''}`
			);
		}
		return (testo ? JSON.parse(testo) : undefined) as T;
	}
	token = (
		await chiedi<{ token: string }>('POST', 'collections/_superusers/auth-with-password', {
			identity,
			password
		})
	).token;
	return {
		url,
		chiedi,
		async tutti<T>(collezione: string, campi: string): Promise<T[]> {
			const out: T[] = [];
			for (let pagina = 1, pagine = 1; pagina <= pagine; pagina++) {
				const r = await chiedi<{ items: T[]; totalPages: number }>(
					'GET',
					`collections/${collezione}/records?perPage=500&page=${pagina}&sort=id&fields=${campi}`
				);
				out.push(...r.items);
				pagine = r.totalPages;
			}
			return out;
		}
	};
}
