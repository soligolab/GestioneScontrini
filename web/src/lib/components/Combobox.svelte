<script lang="ts" module>
	export interface Voce {
		id: string;
		nome: string;
		colore?: string;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { normalizza } from '#lib/aggregazioni.js';

	interface Props {
		id: string;
		label: string;
		voci: Voce[];
		/** id della voce scelta; vuoto se il testo è un nome nuovo (verrà creato al salvataggio) */
		value?: string;
		testo?: string;
		required?: boolean;
		errore?: string;
		placeholder?: string;
		onscelta?: (voce: Voce) => void;
	}

	let {
		id,
		label,
		voci,
		value = $bindable(''),
		testo = $bindable(''),
		required = false,
		errore = '',
		placeholder = '',
		onscelta
	}: Props = $props();

	let aperto = $state(false);
	let attivo = $state(0);
	let contenitore = $state<HTMLDivElement>();

	// Testo allineato alla voce scelta da fuori (es. modifica di una spesa, persona predefinita).
	// Reagisce solo a value e voci: mentre si scrive non deve riscrivere il campo.
	$effect(() => {
		const v = value;
		const lista = voci;
		untrack(() => {
			const scelta = lista.find((x) => x.id === v);
			if (scelta && normalizza(scelta.nome) !== normalizza(testo)) testo = scelta.nome;
		});
	});

	const trova = (t: string) => voci.find((v) => normalizza(v.nome) === normalizza(t.trim()));

	const esatta = $derived(trova(testo));
	const suggerimenti = $derived.by(() => {
		const q = normalizza(testo.trim());
		const scelta = voci.find((v) => v.id === value);
		const lista =
			!q || (scelta && scelta.nome === testo)
				? voci
				: voci.filter((v) => normalizza(v.nome).includes(q));
		return lista.slice(0, 8);
	});
	const mostraCrea = $derived(testo.trim() !== '' && !esatta);
	const opzioni = $derived(suggerimenti.length + (mostraCrea ? 1 : 0));

	function scegli(voce: Voce) {
		value = voce.id;
		testo = voce.nome;
		aperto = false;
		onscelta?.(voce);
	}

	function scrivi(e: Event) {
		// il testo si legge dall'evento: il valore collegato (bind) potrebbe non essere ancora aggiornato
		const t = (e.currentTarget as HTMLInputElement).value;
		testo = t;
		aperto = true;
		attivo = 0;
		value = trova(t)?.id ?? '';
	}

	function tasto(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			aperto = true;
			attivo = Math.min(attivo + 1, opzioni - 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			attivo = Math.max(attivo - 1, 0);
		} else if (e.key === 'Enter' && aperto && opzioni > 0) {
			e.preventDefault();
			if (attivo < suggerimenti.length) scegli(suggerimenti[attivo]);
			else aperto = false; // "Crea": il nome resta nel campo e sarà creato al salvataggio
		} else if (e.key === 'Escape') {
			aperto = false;
		}
	}

	/** Il focus è uscito dal componente (non verso una sua parte): chiude e normalizza il testo. */
	function esci(e: FocusEvent) {
		if (e.relatedTarget instanceof Node && contenitore?.contains(e.relatedTarget)) return;
		aperto = false;
		if (esatta) {
			value = esatta.id;
			testo = esatta.nome;
		}
	}
</script>

<div class="relative" bind:this={contenitore} onfocusout={esci}>
	<label class="label" for={id}>{label}</label>
	<div class="relative">
		<input
			{id}
			class="input pr-16"
			type="text"
			role="combobox"
			autocomplete="off"
			aria-expanded={aperto}
			aria-controls="{id}-lista"
			aria-invalid={errore ? 'true' : undefined}
			{required}
			{placeholder}
			bind:value={testo}
			oninput={scrivi}
			onfocus={() => (aperto = true)}
			onkeydown={tasto}
		/>
		{#if testo.trim() && !value && !esatta}
			<span
				class="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-900/50 dark:text-brand-200"
			>
				{m.combobox_new()}
			</span>
		{/if}
	</div>
	{#if aperto && opzioni > 0}
		<ul
			id="{id}-lista"
			role="listbox"
			class="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
		>
			{#each suggerimenti as voce, i (voce.id)}
				<li
					role="option"
					aria-selected={i === attivo}
					class="flex cursor-pointer items-center gap-2 px-3 py-2 aria-selected:bg-slate-100 dark:aria-selected:bg-slate-800"
					onmousedown={(e) => e.preventDefault()}
					onclick={() => scegli(voce)}
					onkeydown={() => {}}
				>
					{#if voce.colore}<span class="size-2.5 rounded-full" style:background-color={voce.colore}
						></span>{/if}
					{voce.nome}
				</li>
			{/each}
			{#if mostraCrea}
				<li
					role="option"
					aria-selected={attivo === suggerimenti.length}
					class="cursor-pointer px-3 py-2 font-medium text-brand-700 aria-selected:bg-slate-100 dark:text-brand-300 dark:aria-selected:bg-slate-800"
					onmousedown={(e) => e.preventDefault()}
					onclick={() => (aperto = false)}
					onkeydown={() => {}}
				>
					{m.combobox_create({ name: testo.trim() })}
				</li>
			{/if}
		</ul>
	{/if}
	{#if errore}<p class="mt-1 text-sm text-red-600 dark:text-red-400">{errore}</p>{/if}
</div>
