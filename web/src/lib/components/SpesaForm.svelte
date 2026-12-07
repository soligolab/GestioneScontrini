<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ClientResponseError } from 'pocketbase';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { auth } from '#lib/auth.svelte.js';
	import { formatCents, parseAmountToCents } from '#lib/money.js';
	import { fromYmd, toYmd, todayYmd } from '#lib/dates.js';
	import {
		aggiornaSpesa,
		creaCategoria,
		creaEsercente,
		creaFondo,
		creaPersona,
		creaSpesa,
		eliminaSpesa,
		ePdf,
		nomeLeggibile,
		tokenFile,
		urlRicevuta
	} from '#lib/data.js';
	import type { Categoria, Esercente, Fondo, Persona, Spesa } from '#lib/types.js';
	import Combobox from './Combobox.svelte';
	import Camera from '@lucide/svelte/icons/camera';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import FileText from '@lucide/svelte/icons/file-text';
	import X from '@lucide/svelte/icons/x';
	import Trash2 from '@lucide/svelte/icons/trash-2';

	interface Props {
		spesa?: Spesa;
		persone: Persona[];
		categorie: Categoria[];
		esercenti: Esercente[];
		fondi: Fondo[];
	}
	let { spesa, persone, categorie, esercenti, fondi }: Props = $props();

	const MAX_FILE = 15 * 1024 * 1024;
	const ULTIMA_PERSONA = 'gs.ultimaPersona';

	// --- Stato del modulo (valori iniziali dalla spesa in modifica) ---
	// la pagina ricrea il modulo ({#key}) quando cambia spesa: basta il valore iniziale
	const iniziale = untrack(() => spesa);
	let data = $state(iniziale ? toYmd(iniziale.data) : todayYmd());
	let importo = $state(
		iniziale
			? (iniziale.importo_cent / 100).toFixed(2).replace('.', getLocale() === 'en' ? '.' : ',')
			: ''
	);
	let esercente = $state(iniziale?.esercente ?? '');
	let esercenteTesto = $state('');
	let persona = $state(iniziale?.persona ?? '');
	let personaTesto = $state('');
	let categoria = $state(iniziale?.categoria ?? '');
	let categoriaTesto = $state('');
	let fondo = $state(iniziale?.fondo ?? '');
	let fondoTesto = $state('');
	let descrizione = $state(iniziale?.descrizione ?? '');
	let esistenti = $state<string[]>(iniziale ? [...iniziale.ricevute] : []);
	let daRimuovere = $state<string[]>([]);
	let nuovi = $state<{ file: File; url: string }[]>([]);

	let errori = $state<Record<string, string>>({});
	let erroreGenerale = $state('');
	let salvataggio = $state(false);
	let confermaElimina = $state(false);
	let token = $state('');

	onMount(() => {
		if (!persona) {
			// prima la persona legata al proprio account, poi l'ultima usata su questo dispositivo
			const esiste = (id: string | null | undefined): id is string =>
				!!id && persone.some((p) => p.id === id);
			const mia = auth.user?.persona;
			const ultima = localStorage.getItem(ULTIMA_PERSONA);
			if (esiste(mia)) persona = mia;
			else if (esiste(ultima)) persona = ultima;
			else if (persone.length === 1) persona = persone[0].id;
		}
		if (esistenti.length) void tokenFile().then((t) => (token = t));
		return () => nuovi.forEach((n) => URL.revokeObjectURL(n.url));
	});

	const anteprima = $derived.by(() => {
		const c = parseAmountToCents(importo);
		return c ? formatCents(c, getLocale()) : '';
	});

	function sceltoEsercente(voce: { id: string }) {
		const e = esercenti.find((x) => x.id === voce.id);
		if (e?.categoria_predefinita && !categoria) categoria = e.categoria_predefinita;
	}

	function aggiungiFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		for (const file of input.files ?? []) {
			if (file.size > MAX_FILE) {
				erroreGenerale = m.file_too_large({ name: file.name });
				continue;
			}
			nuovi.push({ file, url: URL.createObjectURL(file) });
		}
		input.value = '';
	}

	function togliNuovo(i: number) {
		URL.revokeObjectURL(nuovi[i].url);
		nuovi.splice(i, 1);
	}

	function togliEsistente(nome: string) {
		esistenti = esistenti.filter((f) => f !== nome);
		daRimuovere.push(nome);
	}

	function valida(): number | null {
		const e: Record<string, string> = {};
		const cent = parseAmountToCents(importo);
		if (cent === null) e.importo = m.amount_invalid();
		else if (cent === 0) e.importo = m.amount_zero();
		if (!esercente && !esercenteTesto.trim()) e.esercente = m.required_field();
		if (!persona && !personaTesto.trim()) e.persona = m.required_field();
		if (!data) e.data = m.required_field();
		errori = e;
		return Object.keys(e).length ? null : cent;
	}

	/** Crea le voci nuove (scritte nei campi con suggerimenti) solo al momento del salvataggio. */
	async function risolviAnagrafiche() {
		if (!persona && personaTesto.trim()) persona = (await creaPersona(personaTesto.trim())).id;
		if (!categoria && categoriaTesto.trim())
			categoria = (await creaCategoria(categoriaTesto.trim())).id;
		if (!fondo && fondoTesto.trim()) fondo = (await creaFondo(fondoTesto.trim())).id;
		if (!esercente && esercenteTesto.trim())
			esercente = (
				await creaEsercente(esercenteTesto.trim(), { categoria_predefinita: categoria || '' })
			).id;
	}

	async function salva(event: SubmitEvent) {
		event.preventDefault();
		erroreGenerale = '';
		const cent = valida();
		if (cent === null) return;
		salvataggio = true;
		try {
			await risolviAnagrafiche();
			const fd = new FormData();
			fd.set('data', fromYmd(data));
			fd.set('importo_cent', String(cent));
			fd.set('persona', persona);
			fd.set('esercente', esercente);
			fd.set('categoria', categoria);
			fd.set('fondo', fondo);
			fd.set('descrizione', descrizione.trim());
			if (spesa) {
				for (const f of daRimuovere) fd.append('ricevute-', f);
				for (const n of nuovi) fd.append('ricevute+', n.file);
				await aggiornaSpesa(spesa.id, fd);
			} else {
				fd.set('inserita_da', auth.user?.id ?? '');
				for (const n of nuovi) fd.append('ricevute', n.file);
				await creaSpesa(fd);
			}
			localStorage.setItem(ULTIMA_PERSONA, persona);
			await goto(resolve('/'), { replaceState: true });
		} catch (e) {
			erroreGenerale = m.error_saving({
				error: e instanceof ClientResponseError ? e.message : String(e)
			});
		} finally {
			salvataggio = false;
		}
	}

	async function elimina() {
		if (!spesa) return;
		if (!confermaElimina) {
			confermaElimina = true;
			return;
		}
		salvataggio = true;
		try {
			await eliminaSpesa(spesa.id);
			await goto(resolve('/'), { replaceState: true });
		} catch (e) {
			erroreGenerale = m.error_saving({ error: String(e) });
			salvataggio = false;
		}
	}
</script>

<form class="space-y-5" onsubmit={salva} novalidate>
	<div class="space-y-4 card p-5">
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label class="label" for="importo">{m.field_amount()}</label>
				<input
					id="importo"
					class="input text-lg font-semibold tabular-nums"
					type="text"
					inputmode="decimal"
					autocomplete="off"
					placeholder="0,00"
					aria-invalid={errori.importo ? 'true' : undefined}
					bind:value={importo}
				/>
				{#if errori.importo}
					<p class="mt-1 text-sm text-red-600 dark:text-red-400">{errori.importo}</p>
				{:else if anteprima}
					<p class="mt-1 text-sm text-slate-500 tabular-nums dark:text-slate-400">{anteprima}</p>
				{/if}
			</div>
			<div>
				<label class="label" for="data">{m.field_date()}</label>
				<input id="data" class="input" type="date" required bind:value={data} />
			</div>
		</div>

		<Combobox
			id="esercente"
			label={m.field_merchant()}
			voci={esercenti}
			bind:value={esercente}
			bind:testo={esercenteTesto}
			errore={errori.esercente}
			onscelta={sceltoEsercente}
		/>

		<div class="grid gap-4 sm:grid-cols-2">
			<Combobox
				id="persona"
				label={m.field_person()}
				voci={persone.filter((p) => p.attiva || p.id === persona)}
				bind:value={persona}
				bind:testo={personaTesto}
				errore={errori.persona}
			/>
			<Combobox
				id="categoria"
				label="{m.field_category()} ({m.optional()})"
				voci={categorie}
				bind:value={categoria}
				bind:testo={categoriaTesto}
			/>
		</div>

		<Combobox
			id="fondo"
			label="{m.field_fund()} ({m.optional()})"
			voci={fondi}
			bind:value={fondo}
			bind:testo={fondoTesto}
		/>

		<div>
			<label class="label" for="descrizione">{m.field_description()} ({m.optional()})</label>
			<textarea id="descrizione" class="input min-h-20" rows="2" bind:value={descrizione}
			></textarea>
		</div>
	</div>

	<div class="space-y-3 card p-5">
		<h2 class="font-semibold">{m.field_receipts()}</h2>
		{#if esistenti.length || nuovi.length}
			<ul class="grid grid-cols-3 gap-3 sm:grid-cols-4">
				{#each esistenti as file (file)}
					<li class="relative">
						{#if spesa && token}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- URL di un file sul server, non una pagina -->
							<a
								href={urlRicevuta(spesa, file, token)}
								target="_blank"
								rel="noopener"
								class="block"
							>
								{#if ePdf(file)}
									{@render iconaPdf(nomeLeggibile(file))}
								{:else}
									<img
										src={urlRicevuta(spesa, file, token, '120x120')}
										alt=""
										class="aspect-square w-full rounded-xl object-cover"
									/>
								{/if}
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{/if}
						{@render pulsanteTogli(() => togliEsistente(file))}
					</li>
				{/each}
				{#each nuovi as n, i (n.url)}
					<li class="relative">
						{#if n.file.type === 'application/pdf'}
							{@render iconaPdf(n.file.name)}
						{:else}
							<img src={n.url} alt="" class="aspect-square w-full rounded-xl object-cover" />
						{/if}
						{@render pulsanteTogli(() => togliNuovo(i))}
					</li>
				{/each}
			</ul>
		{/if}
		<div class="flex flex-wrap gap-2">
			<label class="btn-secondary cursor-pointer md:hidden">
				<Camera class="size-4" />{m.add_photo()}
				<input
					class="sr-only"
					type="file"
					accept="image/*"
					capture="environment"
					onchange={aggiungiFile}
				/>
			</label>
			<label class="btn-secondary cursor-pointer">
				<Paperclip class="size-4" />{m.add_file()}
				<input
					class="sr-only"
					type="file"
					accept="image/*,application/pdf"
					multiple
					onchange={aggiungiFile}
				/>
			</label>
		</div>
	</div>

	{#if erroreGenerale}
		<p
			class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
			role="alert"
		>
			{erroreGenerale}
		</p>
	{/if}

	<div class="flex flex-wrap items-center gap-3">
		<button class="btn-primary min-w-32" type="submit" disabled={salvataggio}>{m.save()}</button>
		<a class="btn-ghost" href={resolve('/')}>{m.cancel()}</a>
		{#if spesa}
			<button
				type="button"
				class="ml-auto btn {confermaElimina
					? 'bg-red-600 text-white hover:bg-red-700'
					: 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950'}"
				disabled={salvataggio}
				onclick={elimina}
			>
				<Trash2 class="size-4" />{confermaElimina ? m.delete_confirm() : m.delete()}
			</button>
		{/if}
	</div>
</form>

{#snippet iconaPdf(nome: string)}
	<span
		class="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl bg-slate-100 p-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
	>
		<FileText class="size-8" />
		<span class="w-full truncate text-center text-xs">{nome}</span>
	</span>
{/snippet}

{#snippet pulsanteTogli(azione: () => void)}
	<button
		type="button"
		class="absolute -top-2 -right-2 flex size-7 items-center justify-center rounded-full bg-slate-900/80 text-white shadow"
		aria-label={m.remove()}
		onclick={azione}
	>
		<X class="size-4" />
	</button>
{/snippet}
