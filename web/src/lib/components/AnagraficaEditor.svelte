<!--
	Modifica di una persona, categoria, esercente o fondo: nome, colore (dalla tavolozza dei grafici), "attiva",
	P.IVA e categoria predefinita, intestatario del fondo; unione con un'altra voce; eliminazione solo se non ha spese.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { ClientResponseError } from 'pocketbase';
	import { m } from '#lib/paraglide/messages.js';
	import { aggiornaVoce, eliminaVoce, unisciVoci, type TipoAnagrafica } from '#lib/data.js';
	import { SERIE, inchiostroSu } from '#lib/grafici/palette.js';
	import type { Categoria, Persona, VoceModificabile } from '#lib/types.js';
	import Check from '@lucide/svelte/icons/check';
	import Merge from '@lucide/svelte/icons/merge';
	import Trash2 from '@lucide/svelte/icons/trash-2';

	interface Props {
		tipo: TipoAnagrafica;
		voce: VoceModificabile;
		/** quante spese la usano */
		spese: number;
		/** le altre voci dello stesso tipo, per l'unione */
		altre: { id: string; nome: string }[];
		categorie: Categoria[];
		persone: Persona[];
		onchiudi: () => void;
		/** messaggio da mostrare dopo un'unione riuscita */
		onunita: (messaggio: string) => void;
	}
	let { tipo, voce, spese, altre, categorie, persone, onchiudi, onunita }: Props = $props();

	const iniziale = untrack(() => ({ ...voce }));
	let nome = $state(iniziale.nome);
	let colore = $state(iniziale.colore ?? '');
	let attiva = $state(iniziale.attiva ?? true);
	let piva = $state(iniziale.piva ?? '');
	let categoriaPredefinita = $state(iniziale.categoria_predefinita ?? '');
	let intestatario = $state(iniziale.persona ?? '');
	let destinazione = $state('');
	let confermaElimina = $state(false);
	let occupato = $state(false);
	let errore = $state('');

	const conColore = $derived(tipo !== 'esercenti');
	const NOMI_TINTE = [
		m.color_blue,
		m.color_orange,
		m.color_aqua,
		m.color_yellow,
		m.color_pink,
		m.color_green,
		m.color_purple,
		m.color_red
	];
	const tinte = $derived.by(() => {
		const base = SERIE.map((s, i) => ({ valore: s.chiaro, nome: NOMI_TINTE[i]() }));
		// un colore fuori tavolozza (scelto altrove) resta selezionabile
		return iniziale.colore && !base.some((t) => t.valore === iniziale.colore?.toLowerCase())
			? [...base, { valore: iniziale.colore, nome: m.color_other() }]
			: base;
	});
	const pivaNonValida = $derived(!!piva.trim() && !/^\d{11}$/.test(piva.trim()));
	const nomeDestinazione = $derived(altre.find((a) => a.id === destinazione)?.nome ?? '');

	function messaggio(e: unknown, modello: (p: { error: string }) => string) {
		if (e instanceof ClientResponseError) {
			const dati = e.response?.data as Record<string, { code?: string }> | undefined;
			if (dati?.nome?.code === 'validation_not_unique') return m.name_taken();
			return modello({ error: e.message });
		}
		return modello({ error: String(e) });
	}

	async function salva(evento: SubmitEvent) {
		evento.preventDefault();
		if (!nome.trim() || pivaNonValida) return;
		occupato = true;
		errore = '';
		try {
			const dati: Partial<VoceModificabile> = { nome: nome.trim() };
			if (conColore) dati.colore = colore;
			if (tipo === 'persone') dati.attiva = attiva;
			if (tipo === 'fondi') dati.persona = intestatario;
			if (tipo === 'esercenti') {
				dati.piva = piva.trim();
				dati.categoria_predefinita = categoriaPredefinita;
			}
			await aggiornaVoce(tipo, voce.id, dati);
			onchiudi();
		} catch (e) {
			errore = messaggio(e, m.error_saving);
		} finally {
			occupato = false;
		}
	}

	async function unisci() {
		if (!destinazione) return;
		occupato = true;
		errore = '';
		try {
			const spostate = await unisciVoci(tipo, voce.id, destinazione);
			onunita(m.merge_done({ count: spostate, to: nomeDestinazione }));
		} catch (e) {
			errore = messaggio(e, m.merge_error);
			occupato = false;
		}
	}

	async function elimina() {
		if (!confermaElimina) {
			confermaElimina = true;
			return;
		}
		occupato = true;
		errore = '';
		try {
			await eliminaVoce(tipo, voce.id);
			onchiudi();
		} catch (e) {
			errore = messaggio(e, m.error_saving);
			occupato = false;
		}
	}
</script>

<form class="space-y-4" onsubmit={salva} novalidate>
	<div class="grid gap-4 sm:grid-cols-2">
		<div>
			<label class="label" for="nome-{voce.id}">{m.field_name()}</label>
			<input
				id="nome-{voce.id}"
				class="input"
				maxlength={tipo === 'esercenti' ? 120 : 60}
				required
				bind:value={nome}
			/>
		</div>

		{#if tipo === 'esercenti'}
			<div>
				<label class="label" for="piva-{voce.id}">
					{m.field_vat()} <span class="font-normal text-slate-500">({m.optional()})</span>
				</label>
				<input
					id="piva-{voce.id}"
					class="input tabular-nums"
					inputmode="numeric"
					autocomplete="off"
					maxlength="11"
					aria-invalid={pivaNonValida}
					bind:value={piva}
				/>
				{#if pivaNonValida}
					<p class="mt-1 text-sm text-red-600 dark:text-red-400">{m.vat_invalid()}</p>
				{/if}
			</div>
			<div>
				<label class="label" for="cat-{voce.id}">{m.field_default_category()}</label>
				<select id="cat-{voce.id}" class="input" bind:value={categoriaPredefinita}>
					<option value="">{m.none_option()}</option>
					{#each categorie as c (c.id)}
						<option value={c.id}>{c.nome}</option>
					{/each}
				</select>
			</div>
		{/if}

		{#if tipo === 'fondi'}
			<div>
				<label class="label" for="intestatario-{voce.id}">{m.field_holder()}</label>
				<select id="intestatario-{voce.id}" class="input" bind:value={intestatario}>
					<option value="">{m.holder_everyone()}</option>
					{#each persone as p (p.id)}
						<option value={p.id}>{p.nome}</option>
					{/each}
				</select>
			</div>
		{/if}

		{#if conColore}
			<fieldset>
				<legend class="label">{m.field_color()}</legend>
				<div class="flex flex-wrap gap-2">
					{#each tinte as t (t.valore)}
						<label
							title={t.nome}
							class="relative grid size-9 cursor-pointer place-items-center rounded-full ring-offset-2 has-checked:ring-2 has-checked:ring-slate-900 has-focus-visible:ring-2 has-focus-visible:ring-brand-500 dark:ring-offset-slate-900 dark:has-checked:ring-white"
							style:background-color={t.valore}
						>
							<input
								class="sr-only"
								type="radio"
								name="colore-{voce.id}"
								value={t.valore}
								aria-label={t.nome}
								bind:group={colore}
							/>
							{#if colore.toLowerCase() === t.valore.toLowerCase()}
								<Check class="size-4" color={inchiostroSu(t.valore)} />
							{/if}
						</label>
					{/each}
				</div>
			</fieldset>
		{/if}

		{#if tipo === 'persone'}
			<label class="flex items-center gap-2 self-end text-sm">
				<input
					type="checkbox"
					class="size-4 rounded border-slate-300 text-brand-600"
					bind:checked={attiva}
				/>
				{m.field_active()}
			</label>
		{/if}
	</div>

	{#if errore}
		<p
			class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
			role="alert"
		>
			{errore}
		</p>
	{/if}

	<div class="flex flex-wrap items-center gap-3">
		<button class="btn-primary min-w-28" type="submit" disabled={occupato || !nome.trim()}>
			{m.save()}
		</button>
		<button class="btn-ghost" type="button" onclick={onchiudi}>{m.cancel()}</button>
	</div>

	<div class="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
		{#if altre.length}
			<div class="flex flex-wrap items-end gap-3">
				<div class="min-w-48 flex-1">
					<label class="label" for="unisci-{voce.id}">{m.merge_into()}</label>
					<select id="unisci-{voce.id}" class="input" bind:value={destinazione}>
						<option value="">{m.none_option()}</option>
						{#each altre as a (a.id)}
							<option value={a.id}>{a.nome}</option>
						{/each}
					</select>
				</div>
				<button
					class="btn-secondary"
					type="button"
					disabled={occupato || !destinazione}
					onclick={unisci}
				>
					<Merge class="size-4" />{m.merge()}
				</button>
			</div>
			{#if destinazione}
				<p class="text-sm text-slate-600 dark:text-slate-300">
					{m.merge_explain({ from: voce.nome, to: nomeDestinazione, count: spese })}
				</p>
			{/if}
		{/if}

		{#if spese === 0}
			<button
				type="button"
				class="btn {confermaElimina
					? 'bg-red-600 text-white hover:bg-red-700'
					: 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950'}"
				disabled={occupato}
				onclick={elimina}
			>
				<Trash2 class="size-4" />{confermaElimina ? m.delete_confirm() : m.delete()}
			</button>
		{:else}
			<p class="text-sm text-slate-500 dark:text-slate-400">
				{m.delete_in_use({ count: spese })}
			</p>
		{/if}
	</div>
</form>
