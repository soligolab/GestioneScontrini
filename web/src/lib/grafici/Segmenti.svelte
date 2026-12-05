<!--
	Barra segmentata alta: un totale diviso in parti (es. per persona). Ogni blocco porta la sua quota
	se ci sta; la legenda sotto dà nomi e importi, e la quota dei blocchi troppo stretti per scriverla.
-->
<script lang="ts">
	import { coloreTema, inchiostroSu } from './palette.js';
	import Legenda from './Legenda.svelte';

	interface Parte {
		id: string;
		nome: string;
		valore: number;
		colore?: string;
	}
	interface Props {
		parti: Parte[];
		formato: (cent: number) => string;
		percentuale: (quota: number) => string;
		descrizione: string;
	}
	let { parti, formato, percentuale, descrizione }: Props = $props();

	let larghezza = $state(0);
	const visibili = $derived(parti.filter((p) => p.valore > 0));
	const totale = $derived(visibili.reduce((a, p) => a + p.valore, 0));
	const quota = (p: Parte) => (totale ? p.valore / totale : 0);
	// il testo entra se il blocco è largo almeno quanto l'etichetta più un po' di margine
	const entra = (p: Parte) => quota(p) * larghezza >= percentuale(quota(p)).length * 7.5 + 14;
</script>

<div
	class="flex h-7 w-full gap-0.5"
	bind:clientWidth={larghezza}
	role="list"
	aria-label={descrizione}
>
	{#each visibili as p (p.id)}
		<div
			role="listitem"
			class="flex min-w-0 items-center rounded px-2 text-xs font-semibold"
			style:flex-grow={p.valore}
			style:flex-basis="0"
			style:background-color={coloreTema(p.colore)}
			style:color={inchiostroSu(p.colore)}
			title="{p.nome}: {formato(p.valore)} ({percentuale(quota(p))})"
			aria-label="{p.nome}: {formato(p.valore)} ({percentuale(quota(p))})"
		>
			{#if entra(p)}{percentuale(quota(p))}{/if}
		</div>
	{/each}
</div>
<div class="mt-3">
	<Legenda
		voci={visibili.map((p) => ({
			id: p.id,
			nome: p.nome,
			colore: p.colore,
			dettaglio: entra(p) ? formato(p.valore) : `${formato(p.valore)} · ${percentuale(quota(p))}`
		}))}
	/>
</div>
