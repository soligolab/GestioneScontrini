export type Tema = 'light' | 'dark' | 'system';
const KEY = 'gs.theme';

function applica(tema: Tema) {
	const scuro =
		tema === 'dark' || (tema === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
	document.documentElement.classList.toggle('dark', scuro);
}

class Theme {
	value = $state<Tema>((localStorage.getItem(KEY) as Tema) || 'system');

	constructor() {
		applica(this.value);
		matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () =>
			applica(this.value)
		);
	}

	set(tema: Tema) {
		this.value = tema;
		localStorage.setItem(KEY, tema);
		applica(tema);
	}
}

export const theme = new Theme();
