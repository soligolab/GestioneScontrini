<!-- Scelta di più voci da un elenco lungo (es. esercenti): si cerca, si aggiunge, si toglie. -->
<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { corrisponde } from '#lib/aggregazioni.js';
	import X from '@lucide/svelte/icons/x';

	interface Props {
		id: string;
		etichetta: string;
		segnaposto: string;
		voci: { id: string; nome: string }[];
		scelti: string[];
	}
	let { id, etichetta, segnaposto, voci, scelti = $bindable() }: Props = $props();

	let cerca = $state('');
	let aperto = $state(false);

	const nome = (v: string) => voci.find((x) => x.id === v)?.nome ?? v;
	const suggerimenti = $derived(
		cerca.trim()
			? voci.filter((v) => !scelti.includes(v.id) && corrisponde(cerca, [v.nome])).slice(0, 8)
			: []
	);

	function aggiungi(v: string) {
		scelti = [...scelti, v];
		cerca = '';
	}
</script>

<div>
	<label class="label" for={id}>{etichetta}</label>
	{#if scelti.length}
		<ul class="mb-2 flex flex-wrap gap-1.5">
			{#each scelti as v (v)}
				<li
					class="flex items-center gap-1 rounded-full bg-brand-600 py-1 pr-1 pl-2.5 text-sm text-white"
				>
					{nome(v)}
					<button
						type="button"
						class="rounded-full p-0.5 hover:bg-white/20"
						aria-label={m.remove_item({ name: nome(v) })}
						onclick={() => (scelti = scelti.filter((x) => x !== v))}
					>
						<X class="size-3.5" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="relative">
		<input
			{id}
			class="input"
			type="search"
			autocomplete="off"
			placeholder={segnaposto}
			role="combobox"
			aria-expanded={aperto && suggerimenti.length > 0}
			aria-controls="{id}-elenco"
			bind:value={cerca}
			onfocus={() => (aperto = true)}
			onblur={() => (aperto = false)}
			onkeydown={(e) => {
				if (e.key === 'Enter' && suggerimenti[0]) {
					e.preventDefault();
					aggiungi(suggerimenti[0].id);
				}
			}}
		/>
		{#if aperto && suggerimenti.length}
			<ul
				id="{id}-elenco"
				role="listbox"
				class="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
			>
				{#each suggerimenti as v (v.id)}
					<li
						role="option"
						aria-selected="false"
						class="cursor-pointer px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
						onmousedown={(e) => {
							e.preventDefault();
							aggiungi(v.id);
						}}
					>
						{v.nome}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
