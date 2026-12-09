// Le domande della pagina di verifica sui conti correnti: di chi è ogni conto, quale movimento corrisponde a
// uno scontrino, che cos'è ogni movimento, gli scontrini senza riscontro e le spese vecchie da valutare.
// Solo HTML: le risposte le salva verifica.ts.
import type { EstrattoLetto } from './conti.ts';
import type { Noti } from './documenti.ts';
import { fondoProposto, type Confermata, type Risposte, type Stato } from './stato.ts';

export interface Contesto {
	noti: Noti;
	risposte: Risposte;
	stato: Stato;
	esc: (s: unknown) => string;
	euro: (c: number | null | undefined) => string;
	scegli: (campo: 'persona' | 'fondo', voci: string[], scelta: string, vuota: string) => string;
	giornoMese: (data: string) => string;
	dellaCarta: (spese: Confermata[], di: Record<string, string>, ignoto: string) => string;
}

export interface Sezione {
	html: string;
	aperte: number;
}

const riga = (aperta: boolean, attributi: string, contenuto: string) =>
	`<li class="${aperta ? 'dubbio' : ''}" ${attributi}>${contenuto}</li>`;

/** I conti delle liste movimenti: di chi sono e a quale fondo corrispondono. Una riga per conto. */
export function righeConti(c: Contesto, estratti: EstrattoLetto[]): Sezione {
	const { noti, risposte, esc, scegli, giornoMese } = c;
	let aperte = 0;
	const html = [...Map.groupBy(estratti, (e) => `conto ${e.numero}`)].map(([conto, suoi]) => {
		const noto = noti.conti.find((f) => f.tipo === 'conto' && `conto ${f.numero}` === conto);
		const persona = risposte.intestatari[conto] ?? noto?.persona ?? '';
		const fondo = risposte.fondiCarte[conto] ?? noto?.nome ?? '';
		const completo = !!risposte.intestatari[conto] && !!risposte.fondiCarte[conto];
		if (!completo) aperte++;
		const periodi = suoi
			.map((e) =>
				e.saldo_iniziale && e.saldo_finale
					? `dal ${giornoMese(e.saldo_iniziale.data)} al ${giornoMese(e.saldo_finale.data)}`
					: 'periodo non scritto'
			)
			.join(', ');
		return riga(
			!completo,
			`data-conto="${esc(conto)}"`,
			`<b>${esc(conto)}</b> <span>lista movimenti ${periodi}, ${suoi.reduce((t, e) => t + e.movimenti.length, 0)} movimenti</span> ${scegli('persona', noti.persone, persona, 'di chi è?')} ${scegli('fondo', noti.fondi, fondo, 'quale fondo è?')} <button type="button" class="intesta">${completo ? 'Cambia' : 'Conferma'}</button>`
		);
	});
	return { html: html.join(''), aperte };
}

const descriviMovimento = (c: Contesto, m: Confermata) =>
	`${c.esc(m.conto)} · ${c.giornoMese(m.data)}${m.ora ? ` ${m.ora}` : ''} · ${c.euro(m.cent)} € · ${c.esc(m.descrizione)}`;

/** Scontrino ↔ movimento del conto: sì o no. */
export function domandeRiscontri(c: Contesto): Sezione {
	const { stato, risposte, esc, euro, giornoMese } = c;
	if (!stato.riscontri.length) return { html: '', aperte: 0 };
	let aperte = 0;
	const forti = stato.riscontri.filter((p) => p.forte && !risposte.riscontri[p.chiave]).length;
	const righe = stato.riscontri.map((p) => {
		const r = risposte.riscontri[p.chiave];
		if (!r) aperte++;
		const bottone = (valore: string, testo: string) =>
			`<button type="button" data-riscontro="${valore}" aria-pressed="${r === valore}">${testo}</button>`;
		return riga(
			!r,
			`data-chiave-riscontro="${esc(p.chiave)}" data-forte="${p.forte}"`,
			`<span class="testo"><a href="#d${p.doc.n}">n. ${p.doc.n}</a> ${esc(p.doc.testo)} · ${giornoMese(p.doc.data)}${p.doc.ora ? ` ${p.doc.ora}` : ''} · ${euro(p.doc.cent)} € ${p.forte ? '<b>✔ data, ora e importo</b>' : '<i>da controllare</i>'}<br>↔ ${descriviMovimento(c, { ...p.mov, cent: -p.mov.cent })}</span> ${bottone('si', 'È questo')} ${bottone('no', 'Non è questo')}`
		);
	});
	const tutti = forti
		? ` <button type="button" class="riscontri-forti">Conferma i ${forti} con data, ora e importo uguali</button>`
		: '';
	return {
		html: `<h2>Scontrini trovati negli estratti dei conti${tutti}</h2><ul>${righe.join('')}</ul>`,
		aperte
	};
}

/** Che cosa è ogni movimento dei conti: una riga per negozio, creditore o ordinante. */
export function domandeMovimenti(c: Contesto): Sezione {
	const { stato, noti, risposte, esc, euro, scegli, giornoMese, dellaCarta } = c;
	const gruppi = stato.gruppi(stato.conti);
	if (!gruppi.length) return { html: '', aperte: 0 };
	const fonti = [
		...new Set(['Stipendio', 'Rimborso', ...Object.values(risposte.negozi).map((r) => r.fonte)])
	].filter(Boolean);
	const righe = gruppi.map((g) => {
		const primo = g.spese[0];
		const entra = primo.tipo === 'ce';
		// un giroconto tra due conti di casa è un passaggio, qualunque cosa dica la descrizione
		const giroconto = g.spese.every((m) => stato.altroConto.has(m.rif));
		const cosa = g.valori.cosa ?? (giroconto ? 'passaggio' : (primo.proposta?.tipo ?? 'spesa'));
		const altro =
			(g.valori.cosa === 'passaggio' && g.valori.fondo) ||
			fondoProposto(primo, stato, noti, risposte.fondiCarte) ||
			'';
		const fonte =
			g.valori.fonte ??
			(primo.proposta?.genere === 'stipendio'
				? 'Stipendio'
				: primo.proposta?.genere === 'pagamento' && entra
					? 'Rimborso'
					: '');
		const opzioni = (['spesa', 'entrata', 'passaggio'] as const)
			.map(
				(v) =>
					`<option value="${v}"${v === cosa ? ' selected' : ''}>${v === 'spesa' ? 'è una spesa' : v === 'entrata' ? 'è un’entrata' : 'è un passaggio tra fondi'}</option>`
			)
			.join('');
		const una = (m: Confermata) =>
			`${giornoMese(m.data)}${m.ora ? ` ${m.ora}` : ''} · ${euro(m.cent)} € · ${esc(m.conto)}`;
		const singole =
			g.spese.length === 1
				? ''
				: `<details data-apri="${esc(g.chiave)}"><summary>${g.spese.length} movimenti: se uno è diverso dagli altri, aprilo qui</summary><ul>${g.spese
						.map((m) => {
							const e = risposte.eccezioni[m.chiave];
							return `<li data-spesa="${esc(m.chiave)}"><span>${una(m)} · ${esc(m.descrizione)}</span> <input name="categoria" list="categorie" maxlength="60" aria-label="Categoria" placeholder="come gli altri" value="${esc(e?.categoria ?? '')}"> ${scegli('persona', noti.persone, e?.persona ?? '', 'come gli altri')} ${scegli('fondo', noti.fondi, e?.fondo ?? '', 'come gli altri')} <button type="button" class="eccezione">Salva</button></li>`;
						})
						.join('')}</ul></details>`;
		const totale = g.spese.reduce((t, m) => t + m.cent, 0);
		const html = `<li class="${g.confermato ? '' : 'dubbio'}" data-gruppo="${esc(g.chiave)}" data-cosa="${cosa}"><span class="testo"><b>${esc(primo.negozio ?? primo.testo)}</b> ${g.spese.length === 1 ? `${una(primo)}<br><small>${esc(primo.descrizione)}</small>` : `${g.spese.length} movimenti · ${euro(totale)} €`}</span>
			<select name="cosa" aria-label="Che cos'è">${opzioni}</select>
			<input name="esercente" class="solo-spesa" list="noti" maxlength="120" aria-label="Negozio" placeholder="negozio" value="${esc(g.valori.esercente)}">
			<input name="categoria" class="solo-spesa" list="categorie" maxlength="60" aria-label="Categoria" placeholder="categoria" value="${esc(g.valori.categoria)}">
			<input name="fonte" class="solo-entrata" list="fonti" maxlength="60" aria-label="Fonte" placeholder="fonte: Stipendio, Rimborso…" value="${esc(fonte)}">
			<span class="non-passaggio">${scegli('persona', noti.persone, g.valori.persona, dellaCarta(g.spese, risposte.intestatari, 'di chi è il conto'))}</span>
			<span class="solo-passaggio">${scegli('fondo', noti.fondi, altro, entra ? 'da quale fondo?' : 'verso quale fondo?')}</span>
			<button type="button" class="negozio">${g.confermato ? 'Cambia' : 'Conferma'}</button>${singole}</li>`;
		return { html, confermato: g.confermato, quante: g.spese.length };
	});
	const aperte = righe.filter((r) => !r.confermato);
	const fatte = righe.filter((r) => r.confermato);
	const pronti = fatte.reduce((t, r) => t + r.quante, 0);
	return {
		html:
			`<datalist id="fonti">${fonti.map((f) => `<option value="${esc(f)}">`).join('')}</datalist>` +
			`<h2>Movimenti dei conti: spesa, entrata o passaggio <small>${pronti} completi su ${stato.conti.length}</small>${aperte.length > 1 ? ' <button type="button" class="tutte" data-elenco="conti">Conferma tutte le righe già compilate</button>' : ''}</h2>` +
			(aperte.length ? `<ul id="conti">${aperte.map((r) => r.html).join('')}</ul>` : '') +
			(fatte.length
				? `<details data-apri="fatti-conti"><summary>Già confermati: ${fatte.length}</summary><ul>${fatte.map((r) => r.html).join('')}</ul></details>`
				: ''),
		aperte: aperte.length
	};
}

/** Scontrini che non compaiono in nessun estratto, in giorni coperti da tutti gli estratti. */
export function domandeSenzaRiscontro(c: Contesto): Sezione {
	const { stato, risposte, esc, euro, giornoMese } = c;
	if (!stato.senzaRiscontro.length) return { html: '', aperte: 0 };
	let aperte = 0;
	const righe = stato.senzaRiscontro.map((d) => {
		const r = risposte.contanti[d.chiave];
		if (r === undefined) aperte++;
		const bottone = (valore: boolean, testo: string) =>
			`<button type="button" data-contanti="${valore}" aria-pressed="${r === valore}">${testo}</button>`;
		return riga(
			r === undefined,
			`data-chiave-contanti="${esc(d.chiave)}"`,
			`<span class="testo"><a href="#d${d.n}">n. ${d.n}</a> ${esc(d.testo)} · ${giornoMese(d.data)} · ${euro(d.cent)} €</span> ${bottone(true, 'Pagato in contanti')} ${bottone(false, 'No, lascialo com’è')}`
		);
	});
	return {
		html: `<h2>Scontrini senza riscontro negli estratti</h2><p>In quei giorni ci sono gli estratti di tutti i conti e le carte, ma lo scontrino non compare: probabilmente è stato pagato in contanti.</p><ul>${righe.join('')}</ul>`,
		aperte
	};
}

/** Le spese vecchie che sembrano passaggi tra fondi: una per una. */
export function domandeValutate(c: Contesto): Sezione {
	const { stato, noti, risposte, esc, euro, scegli, giornoMese } = c;
	if (!stato.daValutare.length) return { html: '', aperte: 0 };
	let aperte = 0;
	const righe = stato.daValutare.map((s) => {
		const v = risposte.valutate[s.id];
		if (!v) aperte++;
		const cosa = v?.cosa ?? 'spesa';
		const opzioni = (['spesa', 'passaggio', 'elimina'] as const)
			.map(
				(o) =>
					`<option value="${o}"${o === cosa ? ' selected' : ''}>${o === 'spesa' ? 'resta una spesa' : o === 'passaggio' ? 'diventa un passaggio' : 'va eliminata'}</option>`
			)
			.join('');
		const daA = (nome: 'da' | 'a', scelta: string) =>
			scegli(
				'fondo',
				noti.fondi,
				scelta,
				nome === 'da' ? 'da quale fondo?' : 'verso quale fondo?'
			).replace('name="fondo"', `name="${nome}"`);
		return riga(
			!v,
			`data-valuta="${esc(s.id)}" data-cosa="${cosa}"`,
			`<span class="testo"><b>${esc(s.esercente)}</b> ${giornoMese(s.data)} · ${euro(s.importo_cent)} € · ${esc(s.persona)} · ${esc(s.categoria)}${s.descrizione ? ` · ${esc(s.descrizione)}` : ''}</span>
			<select name="cosa" aria-label="Che cosa ne faccio">${opzioni}</select>
			<input name="categoria" class="solo-spesa" list="categorie" maxlength="60" aria-label="Categoria" placeholder="categoria" value="${esc(v?.categoria ?? '')}">
			<span class="solo-passaggio">${daA('da', v?.da ?? '')} → ${daA('a', v?.a ?? '')}</span>
			<button type="button" class="valuta">${v ? 'Cambia' : 'Salva'}</button>`
		);
	});
	return {
		html: `<h2>Spese vecchie da valutare una per una</h2><p>Sembrano totali della carta o prelievi: decidi tu che cosa sono.</p><ul>${righe.join('')}</ul>`,
		aperte
	};
}
