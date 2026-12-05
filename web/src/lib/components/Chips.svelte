<!-- Pulsanti a scelta multipla (persone, anni, mesi…): nessuno scelto = tutti. -->
<script lang="ts">
	import { coloreTema } from '#lib/grafici/palette.js';

	interface Props {
		etichetta: string;
		voci: { id: string; nome: string; colore?: string }[];
		scelti: string[];
	}
	let { etichetta, voci, scelti = $bindable() }: Props = $props();

	function cambia(id: string) {
		scelti = scelti.includes(id) ? scelti.filter((x) => x !== id) : [...scelti, id];
	}
</script>

<fieldset>
	<legend class="label">{etichetta}</legend>
	<div class="flex flex-wrap gap-1.5">
		{#each voci as v (v.id)}
			<button
				type="button"
				aria-pressed={scelti.includes(v.id)}
				onclick={() => cambia(v.id)}
				class="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-700 aria-pressed:border-brand-600 aria-pressed:bg-brand-600 aria-pressed:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
			>
				{#if v.colore}<span
						class="size-2 rounded-full ring-1 ring-white/70"
						style:background-color={coloreTema(v.colore)}
					></span>{/if}
				{v.nome}
			</button>
		{/each}
	</div>
</fieldset>
