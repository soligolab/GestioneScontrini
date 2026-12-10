// Pagina locale per controllare i documenti letti, con la foto accanto ai campi.
//
//   node tools/scontrini/verifica.ts <archivio>     → http://127.0.0.1:8095
//
// Salva in <archivio> solo quello che viene confermato: verificati.json (i documenti), intestatari.json (di chi
// è ogni carta o conto), doppioni.json (le risposte sulle spese con stessa data e importo), negozi.json (negozio,
// categoria e persona) ed eccezioni.json (le singole spese diverse dalle altre dello stesso negozio).
// Da <archivio>/regole.json, se c'è, prende le categorie da proporre (vedi README).
// Non scrive nel database.
// Risponde solo a questo PC. Con ASCOLTA=<indirizzo del PC nella rete di casa> risponde anche al telefono, a chi
// apre una volta l'indirizzo con la chiave che stampa all'avvio. La chiave sta in
// <archivio>/chiave-telefono.txt: per cambiarla spostala altrove e riavvia. Le stesse variabili d'ambiente di documenti.ts per gli esercenti noti.
import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { estrattiConto, type EstrattoLetto } from './conti.ts';
import type { Cosa } from './dettagli.ts';
import { datiNoti, documenti, type DocumentoLetto } from './documenti.ts';
import {
	domandeMovimenti,
	domandeRiscontri,
	domandeSenzaRiscontro,
	domandeValutate,
	righeConti,
	type Contesto
} from './pagina-conti.ts';
import {
	calcola,
	caricaRisposte,
	contoDi,
	idSpesa,
	speseDi,
	type Confermata,
	type Stato,
	type Verificato
} from './stato.ts';

const esegui = promisify(execFile);
const PORTA = Number(process.env.PORTA ?? 8095);
/** Dalla rete di casa solo chi ha la chiave; il PC stesso entra senza. */
const ASCOLTA = process.env.ASCOLTA;
const archivio = process.argv[2];
if (!archivio || !existsSync(archivio)) {
	console.error('Uso: node tools/scontrini/verifica.ts <archivio>');
	process.exit(1);
}
/** La stessa a ogni avvio, così il telefono resta dentro anche dopo un riavvio della pagina. */
const CHIAVE = (() => {
	const file = join(archivio, 'chiave-telefono.txt');
	if (existsSync(file)) return readFileSync(file, 'utf8').trim();
	const nuova = randomBytes(18).toString('base64url');
	writeFileSync(file, nuova, { mode: 0o600 });
	return nuova;
})();
const BISCOTTO = 'verifica';
const stessa = (a: string | null | undefined) =>
	!!a && a.length === CHIAVE.length && timingSafeEqual(Buffer.from(a), Buffer.from(CHIAVE));

function scrivi(nome: string, dati: unknown) {
	const file = join(archivio, nome);
	writeFileSync(file + '.tmp', JSON.stringify(dati, null, '\t') + '\n');
	renameSync(file + '.tmp', file);
}
const risposte = caricaRisposte(archivio);
const {
	verificati,
	intestatari,
	fondiCarte,
	doppioni,
	negozi,
	eccezioni,
	riscontri,
	contanti,
	valutate
} = risposte;

// si rilegge ogni volta che si apre la pagina: i dati del database cambiano con l'app e con importa.ts
let noti = await datiNoti();
const elenco = () => documenti(archivio, noti, Object.keys(risposte.regole.codici));

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const euro = (c: number | null | undefined) =>
	c == null ? '' : (c / 100).toFixed(2).replace('.', ',');

const CAMPI = [
	['tipo', 'Tipo'],
	['data', 'Data'],
	['totale', 'Totale'],
	['conto', 'Carta o conto'],
	['esercente', 'Esercente'],
	['piva', 'P.IVA']
] as const;

function scheda(d: DocumentoLetto, i: number): string {
	const v = verificati[d.id];
	const letto = {
		tipo: d.tipo,
		data: d.data?.valore ?? '',
		totale: euro(d.totale_cent?.valore),
		conto: d.conto?.valore ?? '',
		esercente: d.esercente?.valore ?? '',
		piva: d.piva?.valore ?? ''
	};
	const sicuri = {
		tipo: d.tipo !== 'altro',
		data: !!d.data?.sicuro,
		totale: !!d.totale_cent?.sicuro,
		conto: !!d.conto?.sicuro,
		esercente: !!d.esercente?.sicuro,
		piva: !!d.piva?.sicuro
	};
	const estratto = d.tipo === 'estratto';
	const campi = CAMPI.filter(([c]) =>
		estratto ? !['esercente', 'piva'].includes(c) : c !== 'conto'
	).map(([c, etichetta]) => {
		const valore = esc(v?.[c] ?? letto[c]);
		const input =
			c === 'tipo'
				? `<select name="tipo">${['scontrino', 'fattura', 'estratto', 'avviso', 'altro']
						.map((t) => `<option${t === valore ? ' selected' : ''}>${t}</option>`)
						.join('')}</select>`
				: `<input name="${c}" ${c === 'data' ? 'type="date"' : ''} ${c === 'esercente' ? 'list="noti"' : ''} value="${valore}">`;
		return `<label class="${v || sicuri[c] ? '' : 'dubbio'}">${etichetta}${input}</label>`;
	});
	const movimenti =
		v?.movimenti ?? d.movimenti.map((m) => ({ ...m, importo: euro(m.importo_cent) }));
	const tabella = !estratto
		? ''
		: `<table>${movimenti
				.map(
					(m, j) => `<tr class="${v || d.movimenti[j]?.sicuro ? '' : 'dubbio'}">
					<td><input type="date" data-m="data" value="${esc(m.data)}"></td>
					<td><input data-m="descrizione" value="${esc(m.descrizione)}"></td>
					<td><input data-m="importo" class="num" value="${esc(m.importo)}"></td>
					<td><button type="button" class="togli" title="Togli la riga">×</button></td></tr>`
				)
				.join(
					''
				)}</table><p class="somma" role="status"></p><button type="button" class="riga">+ riga</button>`;
	return `<article id="d${i + 1}" data-id="${esc(d.id)}" class="${v ? v.esito : ''}">
	<div class="foto">${d.foto
		.map((f) => {
			const url = `/foto/${encodeURIComponent(f.file)}?r=${f.rotazione}`;
			return `<div class="vista"><img loading="lazy" draggable="false" src="${esc(url)}" alt="">
			<div class="zoom"><button type="button" data-z="1.5" title="Ingrandisci">+</button><button type="button" data-z="0.667" title="Rimpicciolisci">−</button><button type="button" data-z="0" title="Foto intera">⤢</button></div></div>`;
		})
		.join('')}</div>
	<form><h2>${i + 1}. ${esc(d.tipo)} <small>${d.foto.length} foto</small> <span class="di"></span> <b class="stato">${v ? esc(v.esito) : ''}</b></h2>
	${campi.join('')}${tabella}
	<p><button>Giusto, salva</button> <button type="button" class="scarta">Non è una spesa</button></p></form></article>`;
}

const scegli = (campo: 'persona' | 'fondo', voci: string[], scelta: string, vuota: string) =>
	`<select name="${campo}" aria-label="${campo}"><option value="">${vuota}</option>${voci
		.map((v) => `<option${v === scelta ? ' selected' : ''}>${esc(v)}</option>`)
		.join('')}</select>`;

const giornoMese = (data: string) => data.split('-').reverse().join('/');
const categorieNote = (stato: Stato) =>
	[
		...new Set([
			...stato.categorie,
			...Object.values(negozi).map((r) => r.categoria),
			...Object.values(eccezioni).map((r) => r.categoria)
		])
	].filter(Boolean);

/** Cosa vale se non si sceglie: "Anna (carta 1234)"; con più carte diverse, "secondo la carta: Anna o Bruno". */
function dellaCarta(spese: Confermata[], di: Record<string, string>, ignoto: string) {
	const carte = [...new Set(spese.map((s) => s.conto))];
	const valori = [...new Set(carte.map((c) => di[c]))];
	if (valori.some((v) => !v)) return ignoto;
	if (valori.length > 1) return esc(`secondo la carta: ${valori.join(' o ')}`);
	return esc(carte.length > 1 ? `${valori[0]} (dalle carte)` : `${valori[0]} (${carte[0]})`);
}

/** Negozio, categoria, persona e fondo: una riga per negozio, con le eccezioni per le singole spese. */
function domandeNegozi(stato: Stato, confermate: Confermata[], titolo: string, id: string) {
	const categoria = (valore: string, segnaposto: string) =>
		`<input name="categoria" list="categorie" maxlength="60" aria-label="Categoria" placeholder="${segnaposto}" value="${esc(valore)}">`;
	const righe = stato.gruppi(confermate).map((g) => {
		const { tipo } = g.spese[0];
		const testo = g.spese[0].negozio ?? g.spese[0].testo;
		const vecchia = tipo === 'vec';
		const una = (s: Confermata) =>
			`${s.n ? `<a href="#d${s.n}">n. ${s.n}</a> ` : ''}${giornoMese(s.data)} · ${euro(s.cent)} €${s.nota ? ` · ${esc(s.nota)}` : ''}`;
		const avviso = g.spese.some((s) => s.avviso)
			? ' <i>È un avviso di pagamento: conferma solo se è stato pagato, altrimenti nel documento premi "Non è una spesa".</i>'
			: '';
		const singole =
			g.spese.length === 1
				? ''
				: `<details data-apri="${esc(g.chiave)}"><summary>${g.spese.length} spese: se una è diversa dalle altre, aprila qui</summary><ul>${g.spese
						.map((s) => {
							const e = eccezioni[s.chiave];
							return `<li data-spesa="${esc(s.chiave)}"><span>${una(s)}</span> ${categoria(e?.categoria ?? '', 'come il negozio')} ${vecchia ? '' : `${scegli('persona', noti.persone, e?.persona ?? '', 'come il negozio')} ${scegli('fondo', noti.fondi, e?.fondo ?? '', 'come il negozio')}`} <button type="button" class="eccezione">Salva</button></li>`;
						})
						.join('')}</ul></details>`;
		const codice = g.spese[0].di
			? ` <i>C’è il codice fiscale di ${esc(g.spese[0].di.persona)}.</i>`
			: '';
		const html = `<li class="${g.confermato ? '' : 'dubbio'}" data-gruppo="${esc(g.chiave)}"><span class="testo"><b>${esc(testo)}</b> ${g.spese.length === 1 ? una(g.spese[0]) : `${g.spese.length} spese · ${euro(g.spese.reduce((t, s) => t + s.cent, 0))} €`}${codice}${avviso}</span>
			${vecchia ? '' : `<input name="esercente" list="noti" maxlength="120" aria-label="Negozio" placeholder="negozio" value="${esc(g.valori.esercente)}">`} ${categoria(g.valori.categoria, 'categoria')} ${vecchia ? '' : `${scegli('persona', noti.persone, g.valori.persona, tipo === 'mov' ? dellaCarta(g.spese, intestatari, 'chi ha la carta') : 'persona?')} ${scegli('fondo', noti.fondi, g.valori.fondo, tipo === 'mov' ? dellaCarta(g.spese, fondiCarte, 'fondo della carta') : 'fondo: non indicato')}`} <button type="button" class="negozio">${g.confermato ? 'Cambia' : 'Conferma'}</button>${singole}</li>`;
		return { html, confermato: g.confermato, quante: g.spese.length };
	});
	const aperte = righe.filter((r) => !r.confermato);
	const fatte = righe.filter((r) => r.confermato);
	const pronte = fatte.reduce((t, r) => t + r.quante, 0);
	const html = !righe.length
		? ''
		: `<h2>${titolo} <small>${pronte} spese complete su ${confermate.length}</small>${aperte.length > 1 ? ` <button type="button" class="tutte" data-elenco="${id}">Conferma tutte le righe già compilate</button>` : ''}</h2>` +
			(aperte.length ? `<ul id="${id}">${aperte.map((r) => r.html).join('')}</ul>` : '') +
			(fatte.length
				? `<details data-apri="fatti-${id}"><summary>Già confermati: ${fatte.length}</summary><ul>${fatte.map((r) => r.html).join('')}</ul></details>`
				: '');
	return { html, aperte: aperte.length };
}

/** Le domande in cima alla pagina: di chi è ogni carta, le possibili spese doppie, negozi e categorie. */
function domande(letti: DocumentoLetto[], estrattiConti: EstrattoLetto[]) {
	const stato = calcola(risposte, noti, letti, estrattiConti);
	const contesto: Contesto = { noti, risposte, stato, esc, euro, scegli, giornoMese, dellaCarta };
	const contiCorrenti = righeConti(contesto, estrattiConti);
	const sezioni = [
		domandeRiscontri(contesto),
		domandeMovimenti(contesto),
		domandeSenzaRiscontro(contesto),
		domandeValutate(contesto)
	];
	const estratti = letti
		.map((d, i) => ({ d, n: i + 1, conto: contoDi(d, verificati[d.id]) }))
		.filter(({ d, conto }) => {
			const v = verificati[d.id];
			return conto && v?.esito !== 'scartato' && (v?.tipo ?? d.tipo) === 'estratto';
		});
	let aperte = 0;
	const conti = [...Map.groupBy(estratti, (e) => e.conto)].map(([conto, suoi]) => {
		const deciso = intestatari[conto];
		const nomi = new Set(suoi.flatMap(({ d }) => d.intestatario?.valore ?? []));
		const proposto = deciso ?? (nomi.size === 1 ? [...nomi][0] : '');
		const fondo = fondiCarte[conto] ?? '';
		const completo = deciso && fondo;
		if (!completo) aperte++;
		return `<li class="${completo ? '' : 'dubbio'}" data-conto="${esc(conto)}"><b>${esc(conto)}</b> <span>${suoi
			.map(({ n }) => `<a href="#d${n}">n. ${n}</a>`)
			.join(
				', '
			)}</span> ${scegli('persona', noti.persone, proposto, 'di chi è?')} ${scegli('fondo', noti.fondi, fondo, 'da quale fondo si paga?')} <button type="button" class="intesta">${completo ? 'Cambia' : 'Conferma'}</button></li>`;
	});

	const voce = (v: { n: number; testo: string }) =>
		`<span>${v.n ? `<a href="#d${v.n}">documento n. ${v.n}</a>` : '<i>già nel database</i>'}: ${esc(v.testo)}</span>`;
	const ripetute = new Set(stato.ripetuti.flatMap((r) => r.chiavi));
	const riga = (c: Stato['coppie'][number]) => {
		const r = stato.doppioni[c.chiave];
		if (!r) aperte++;
		const bottone = (valore: string, testo: string) =>
			`<button type="button" data-risposta="${valore}" aria-pressed="${r === valore}">${testo}</button>`;
		return `<li class="${r ? '' : 'dubbio'}" data-chiave="${esc(c.chiave)}"><b>${giornoMese(c.a.data)} · ${euro(c.a.cent)} €</b> ${voce(c.a)} ${voce(c.b)} ${bottone('stessa', 'È la stessa spesa')} ${bottone('diverse', 'Sono due spese')}</li>`;
	};
	// un estratto fotografato due volte: una riga sola, le coppie restano lì sotto per chi vuole cambiarne una
	const coppie = [
		...stato.ripetuti.map(
			(e) =>
				`<li><span><a href="#d${e.copia}">Il documento n. ${e.copia}</a> ripete l’estratto <a href="#d${e.originale}">n. ${e.originale}</a>: le sue ${e.righe} righe contano una volta sola.</span><details><summary>Le righe una per una, se una è davvero un’altra spesa</summary><ul>${stato.coppie
					.filter((c) => e.chiavi.includes(c.chiave))
					.map(riga)
					.join('')}</ul></details></li>`
		),
		...stato.coppie.filter((c) => !ripetute.has(c.chiave)).map(riga)
	];
	const nuove = domandeNegozi(
		stato,
		stato.nuove,
		'Spese nuove: negozio, categoria, persona e fondo',
		'nuove'
	);
	const ricatalogare = domandeNegozi(
		stato,
		stato.vecchie,
		'Spese già nel database: la categoria nuova',
		'vecchie'
	);
	const { importate } = stato;
	aperte += nuove.aperte + ricatalogare.aperte + contiCorrenti.aperte;
	for (const s of sezioni) aperte += s.aperte;
	const html =
		(conti.length || contiCorrenti.html
			? `<h2>Di chi sono le carte e i conti</h2><ul>${conti.join('')}${contiCorrenti.html}</ul>`
			: '') +
		(coppie.length
			? `<h2>Stessa data e stesso importo: è una spesa sola?</h2><ul>${coppie.join('')}</ul>`
			: '') +
		nuove.html +
		ricatalogare.html +
		(importate
			? `<p>${importate} spese di questi documenti sono già nel database: si correggono nell’app.</p>`
			: '') +
		sezioni.map((s) => s.html).join('');
	const di = Object.fromEntries(estratti.map(({ d, conto }) => [d.id, intestatari[conto] ?? '']));
	return { html, aperte, di, categorie: categorieNote(stato) };
}

const STILE = `#domande{margin:20px;padding:4px 20px;background:#fff;border-radius:12px}#domande:empty{display:none}#domande ul{list-style:none;padding:0}#domande li{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px;border-left:4px solid #10b981;margin:6px 0}#domande li.dubbio{border-color:#f59e0b;background:#fffbeb}#domande select{width:auto}#domande li input{width:180px}#domande .testo{flex:1 1 320px}#domande li details{flex-basis:100%}#domande h2 small{font-size:15px;font-weight:400}summary{cursor:pointer;padding:6px 0}
[aria-pressed=true]{background:#0f766e;color:#fff}header a{color:#fff}article,#domande{scroll-margin-top:60px}.di{font-size:16px;font-weight:400}
body{font:16px system-ui;margin:0;background:#f1f5f9;color:#0f172a}header{padding:12px 20px;background:#0f766e;color:#fff;position:sticky;top:0;z-index:2}
article{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;background:#fff;margin:20px;padding:16px;border-radius:12px;border-left:8px solid #f59e0b}
article.giusto{border-color:#10b981}article.scartato{border-color:#94a3b8}article.scartato form{opacity:.6}
.foto{display:flex;gap:8px;overflow-x:auto;max-height:80vh;position:sticky;top:60px;align-self:start}
.vista{position:relative;flex:none;align-self:start;max-width:100%;overflow:hidden;border-radius:6px;cursor:zoom-in}.vista img{display:block;max-width:100%;max-height:78vh;transform-origin:0 0;user-select:none}
.vista.grande{cursor:grab;touch-action:none}.zoom{position:absolute;top:8px;right:8px;display:flex;gap:4px}.zoom button{width:40px;padding:6px 0;box-shadow:0 1px 4px #0006}
.somma{position:sticky;bottom:0;background:#fff;padding:8px 0;margin:4px 0;font-variant-numeric:tabular-nums}
label{display:grid;grid-template-columns:90px 1fr;margin:8px 0;align-items:center}input,select{font:inherit;padding:6px;border:1px solid #cbd5e1;border-radius:6px;width:100%;box-sizing:border-box}
.dubbio input,.dubbio select{background:#fef3c7;border-color:#f59e0b}table{width:100%;border-spacing:2px}td:nth-child(1){width:150px}td:nth-child(3){width:100px}td:nth-child(4){width:30px}.num{text-align:right}
button{font:inherit;padding:8px 14px;border:0;border-radius:8px;background:#e2e8f0;cursor:pointer}form p button:first-child{background:#0f766e;color:#fff}.ok{color:#047857}.attenzione{color:#b45309;font-weight:600}
@media(max-width:900px){article{grid-template-columns:1fr}}
li[data-cosa]:not([data-cosa=spesa]) .solo-spesa,li[data-cosa]:not([data-cosa=entrata]) .solo-entrata,li[data-cosa]:not([data-cosa=passaggio]) .solo-passaggio,li[data-cosa=passaggio] .non-passaggio{display:none}#domande li small{color:#475569}`;

const SCRIPT = `
// somma delle righe confrontata col totale, aggiornata a ogni tasto
const cent=s=>/^-?\\d+,\\d{2}$/.test(s.trim())?Number(s.trim().replace(',','')):null;
const euro=c=>(c/100).toLocaleString('it-IT',{minimumFractionDigits:2})+' €';
function somma(f){
	const p=f.querySelector('.somma');if(!p)return;
	const righe=[...f.querySelectorAll('[data-m=importo]')].map(e=>cent(e.value)),storti=righe.filter(c=>c===null).length;
	const s=righe.reduce((a,c)=>a+(c??0),0),t=cent(f.elements.totale.value),ok=!storti&&s===t;
	p.className='somma '+(ok?'ok':'attenzione');
	p.textContent=righe.length+(righe.length===1?' riga':' righe')+' · somma '+euro(s)+' · '+(t===null?'totale da scrivere come 12,50':'totale '+euro(t)+' · '+(s===t?(ok?'✔ torna':'torna'):s<t?'mancano '+euro(t-s):euro(s-t)+' di troppo'))+(storti?' · importi da scrivere come 12,50: '+storti:'');
}
document.addEventListener('input',e=>{if(e.target.form)somma(e.target.form)});
document.querySelectorAll('form').forEach(somma);

// zoom: clic per ingrandire in quel punto, trascina per spostarti, rotella per regolare
const stati=new WeakMap(),stato=v=>stati.get(v)??{z:1,x:0,y:0};
function metti(v,z,x,y){
	const i=v.querySelector('img'),w=i.offsetWidth,h=i.offsetHeight;
	z=Math.min(12,Math.max(1,z));if(z<1.05)z=1;
	x=Math.min(0,Math.max(w*(1-z),x));y=Math.min(0,Math.max(h*(1-z),y));
	stati.set(v,{z,x,y});v.classList.toggle('grande',z>1);
	i.style.transform=z>1?'translate('+x+'px,'+y+'px) scale('+z+')':'';
	// la foto a piena risoluzione si carica solo quando serve
	if(z>1&&!v.dataset.intera){v.dataset.intera='1';const g=new Image();g.onload=()=>{i.src=g.src};g.src=i.src+'&intera=1'}
}
function zoom(v,z,px,py){
	const s=stato(v),b=v.getBoundingClientRect();px=px===undefined?b.width/2:px-b.left;py=py===undefined?b.height/2:py-b.top;
	z=Math.min(12,Math.max(1,z));metti(v,z,px-(px-s.x)*z/s.z,py-(py-s.y)*z/s.z);
}
let presa=null;
document.addEventListener('pointerdown',e=>{
	const v=e.target.closest('.vista');if(!v||e.button||e.target.closest('.zoom'))return;
	presa={v,...stato(v),px:e.clientX,py:e.clientY,mossa:false};v.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
	if(!presa)return;const dx=e.clientX-presa.px,dy=e.clientY-presa.py;
	if(Math.hypot(dx,dy)>4)presa.mossa=true;
	if(presa.mossa&&presa.z>1)metti(presa.v,presa.z,presa.x+dx,presa.y+dy);
});
document.addEventListener('pointerup',e=>{
	if(presa&&!presa.mossa)zoom(presa.v,presa.z>1?1:3,e.clientX,e.clientY);presa=null;
});
document.addEventListener('pointercancel',()=>{presa=null});
document.addEventListener('wheel',e=>{
	const v=e.target.closest('.vista');if(!v||(stato(v).z===1&&!e.ctrlKey))return;
	e.preventDefault();zoom(v,stato(v).z*(e.deltaY<0?1.2:1/1.2),e.clientX,e.clientY);
},{passive:false});

const conta=()=>{document.querySelector('#conta').textContent=document.querySelectorAll('article.giusto,article.scartato').length+' / '+document.querySelectorAll('article').length};
// domande in cima: si ricalcolano dopo ogni conferma
async function chiedi(){
	const r=await fetch('/domande').catch(()=>null);if(!r||!r.ok)return;
	const d=await r.json(),q=document.querySelector('#domande'),aperti=new Set([...q.querySelectorAll('details[open]')].map(e=>e.dataset.apri));
	q.innerHTML=d.html;
	// quello che stavi scrivendo nelle altre righe resta
	for(const e of q.querySelectorAll('details'))e.open=aperti.has(e.dataset.apri);
	for(const e of q.querySelectorAll('li input,li select')){const b=bozze.get(diChi(e));if(b!==undefined)e.value=b;if(e.name==='cosa')riga(e).dataset.cosa=e.value}
	document.querySelector('#categorie').replaceChildren(...d.categorie.map(c=>new Option(c,c)));
	document.querySelector('#aperte').textContent=d.aperte?d.aperte+(d.aperte===1?' domanda per te':' domande per te'):'nessuna domanda aperta';
	for(const a of document.querySelectorAll('article')){const p=d.di[a.dataset.id];a.querySelector('.di').textContent=p?'di '+p:''}
}
const bozze=new Map(),riga=e=>e.closest('li'),idRiga=l=>JSON.stringify([l.dataset.conto,l.dataset.gruppo,l.dataset.spesa,l.dataset.valuta,l.dataset.chiaveRiscontro,l.dataset.chiaveContanti]),diChi=e=>idRiga(riga(e))+e.name;
document.addEventListener('input',e=>{if(e.target.closest('#domande li'))bozze.set(diChi(e.target),e.target.value)});
// negozio già noto: propone la sua categoria, se non ne hai scritta una
document.addEventListener('change',e=>{
	if(!e.target.matches('#domande [name=esercente]'))return;
	const c=riga(e.target).querySelector('[name=categoria]'),o=[...document.querySelectorAll('#noti option')].find(o=>o.value===e.target.value.trim());
	if(!c.value&&o&&o.dataset.categoria){c.value=o.dataset.categoria;bozze.set(diChi(c),c.value)}
});
async function completa(l,dati){
	for(const e of l.querySelectorAll(':scope > input,:scope > select,:scope > span > select'))dati[e.name]=e.value.trim();
	await rispondi(dati,l);
}
// solo le righe a cui non manca niente; una categoria nuova si chiede comunque
async function confermaTutte(id){
	const pronte=[...document.getElementById(id).children].filter(l=>{
		const v=n=>l.querySelector(':scope > [name='+n+']')?.value.trim();
		const cosa=v('cosa');if(cosa==='entrata')return true;if(cosa==='passaggio')return !!l.querySelector('[name=fondo]').value;
	return v('categoria')&&v('esercente')!==''&&(v('persona')!==''||!l.dataset.gruppo.startsWith('doc '));
	});
	if(!pronte.length)return alert('Nessuna riga è completa: manca la categoria o la persona.');
	if(!confirm('Confermi '+pronte.length+(pronte.length===1?' riga così com’è?':' righe così come le vedi?')))return;
	for(const l of pronte){
		const dati={gruppo:l.dataset.gruppo};
		for(const e of l.querySelectorAll(':scope > input,:scope > select,:scope > span > select'))dati[e.name]=e.value.trim();
		if(!await manda(dati,l))break;
	}
	await chiedi();
}
async function confermaForti(){
	const forti=[...document.querySelectorAll('[data-forte=true].dubbio')];
	if(!forti.length||!confirm('Confermi '+forti.length+' scontrini trovati negli estratti con data, ora e importo uguali?'))return;
	for(const l of forti)if(!await manda({chiaveRiscontro:l.dataset.chiaveRiscontro,risposta:'si'},l))break;
	await chiedi();
}
// che cos'è: mostra solo i campi che servono
document.addEventListener('change',e=>{if(e.target.matches('#domande [name=cosa]'))riga(e.target).dataset.cosa=e.target.value});
async function rispondi(dati,l){if(await manda(dati,l))await chiedi()}
async function manda(dati,l){
	const r=await fetch('/rispondi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(dati)}).catch(()=>null);
	if(r&&r.status===409){return confirm(await r.text())?manda({...dati,nuova:true},l):false}
	if(r&&r.ok&&l)for(const k of [...bozze.keys()])if(k.startsWith(idRiga(l)))bozze.delete(k);
	if(!r||!r.ok)alert('Non salvato: '+(r?await r.text():'il programma è spento'));
	return !!r&&r.ok;
}
async function salva(a,esito){
	const f=a.querySelector('form'),d={esito,id:a.dataset.id,movimenti:[]};
	for(const e of f.elements)if(e.name)d[e.name]=e.value.trim();
	for(const r of f.querySelectorAll('tr')){const m={};for(const e of r.querySelectorAll('[data-m]'))m[e.dataset.m]=e.value.trim();d.movimenti.push(m)}
	const r=await fetch('/salva',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}).catch(()=>null);
	if(!r||!r.ok){alert('Non salvato: '+(r?await r.text():'il programma è spento'));return}
	a.className=esito;a.querySelector('.stato').textContent=esito;a.querySelectorAll('.dubbio').forEach(e=>e.classList.remove('dubbio'));conta();
	await chiedi();
	if(a.nextElementSibling)a.nextElementSibling.scrollIntoView({behavior:'smooth'});
}
document.addEventListener('submit',e=>{e.preventDefault();salva(e.target.closest('article'),'giusto')});
document.addEventListener('click',e=>{
	if(e.target.matches('.scarta'))salva(e.target.closest('article'),'scartato');
	if(e.target.matches('.intesta')){const l=e.target.closest('li');completa(l,{conto:l.dataset.conto})}
	if(e.target.matches('.tutte'))confermaTutte(e.target.dataset.elenco);
	if(e.target.matches('.negozio')){const l=riga(e.target);completa(l,{gruppo:l.dataset.gruppo})}
	if(e.target.matches('.eccezione')){const l=riga(e.target);completa(l,{spesa:l.dataset.spesa})}
	if(e.target.matches('[data-riscontro]'))rispondi({chiaveRiscontro:e.target.closest('li').dataset.chiaveRiscontro,risposta:e.target.dataset.riscontro});
	if(e.target.matches('.riscontri-forti'))confermaForti();
	if(e.target.matches('[data-contanti]'))rispondi({chiaveContanti:e.target.closest('li').dataset.chiaveContanti,contanti:e.target.dataset.contanti});
	if(e.target.matches('.valuta')){const l=riga(e.target),d={valuta:l.dataset.valuta};for(const x of l.querySelectorAll('select,input'))d[x.name]=x.value.trim();rispondi(d,l)}
	if(e.target.matches('[data-risposta]'))rispondi({chiave:e.target.closest('li').dataset.chiave,risposta:e.target.dataset.risposta});
	if(e.target.matches('[data-z]')){const v=e.target.closest('.vista'),k=Number(e.target.dataset.z);zoom(v,k?stato(v).z*k:1)}
	if(e.target.matches('.togli')){const f=e.target.form;e.target.closest('tr').remove();somma(f)}
	if(e.target.matches('.riga'))e.target.form.querySelector('table').insertAdjacentHTML('beforeend','<tr><td><input type="date" data-m="data"></td><td><input data-m="descrizione"></td><td><input data-m="importo" class="num"></td><td><button type="button" class="togli" title="Togli la riga">×</button></td></tr>'),somma(e.target.form);
});conta();chiedi();`;

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const IMPORTO = /^-?\d+,\d{2}$/;

/** null se va bene, altrimenti cosa correggere. */
function errore(v: Verificato): string | null {
	if (v.esito === 'scartato') return null;
	if (!DATA.test(v.data)) return 'manca la data';
	if (!IMPORTO.test(v.totale)) return 'il totale va scritto come 12,50';
	if (v.conto !== undefined && v.tipo === 'estratto' && !/^(carta|conto) \d{4}$/.test(v.conto))
		return 'la carta va scritta come "carta 1234" (o "conto 1234"), con le ultime 4 cifre';
	if (v.tipo !== 'estratto') return v.esercente ? null : 'manca l’esercente';
	const storto = v.movimenti.findIndex(
		(m) => !DATA.test(m.data) || !IMPORTO.test(m.importo) || !m.descrizione
	);
	return storto < 0 ? null : `il movimento ${storto + 1} è incompleto (importo come 12,50)`;
}

const server = createServer(async (req, res) => {
	const rispondi = (stato: number, tipo: string, corpo: string | Buffer) =>
		res.writeHead(stato, { 'Content-Type': tipo, 'Cache-Control': 'no-store' }).end(corpo);
	const testo = (stato: number, t: string) => rispondi(stato, 'text/plain; charset=utf-8', t);
	try {
		// solo gli indirizzi giusti, anche contro pagine web che provano a chiamare questo indirizzo
		const host = req.headers.host ?? '';
		const locale = [`127.0.0.1:${PORTA}`, `localhost:${PORTA}`].includes(host);
		if (!locale && host !== `${ASCOLTA}:${PORTA}`) return testo(403, 'no');
		const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORTA}`);
		if (!locale) {
			if (stessa(url.searchParams.get('chiave'))) {
				res.writeHead(303, {
					Location: '/',
					'Set-Cookie': `${BISCOTTO}=${CHIAVE}; HttpOnly; SameSite=Lax; Path=/`
				});
				return res.end();
			}
			const biscotto = (req.headers.cookie ?? '')
				.split(/;\s*/)
				.find((c) => c.startsWith(`${BISCOTTO}=`))
				?.slice(BISCOTTO.length + 1);
			if (!stessa(biscotto))
				return testo(403, 'serve la chiave: apri l’indirizzo stampato all’avvio');
		}
		if (['/', '/salva'].includes(url.pathname)) noti = await datiNoti();
		const letti = elenco();
		const conti = estrattiConto(archivio);
		if (req.method === 'GET' && url.pathname === '/') {
			const pagina = `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Verifica scontrini</title><style>${STILE}</style>
<header>Verificati <b id="conta"></b> · <a href="#domande" id="aperte"></a> · in giallo i campi da controllare · clic sulla foto per ingrandire, trascina per spostarti, rotella per regolare</header>
<datalist id="noti">${calcola(risposte, noti, letti, conti)
				.esercenti.map(
					(e) => `<option value="${esc(e.nome)}" data-categoria="${esc(e.categoria)}">`
				)
				.join('')}</datalist><datalist id="categorie"></datalist>
<section id="domande"></section><main>${letti.map(scheda).join('')}</main><script>${SCRIPT}</script></html>`;
			return rispondi(200, 'text/html; charset=utf-8', pagina);
		}
		if (req.method === 'GET' && url.pathname.startsWith('/foto/')) {
			const nome = decodeURIComponent(url.pathname.slice(6));
			// solo file che stanno nell'elenco: niente percorsi costruiti da fuori
			const foto = letti.flatMap((d) => d.foto).find((f) => f.file === nome);
			if (!foto) return testo(404, 'foto non trovata');
			const { stdout } = await esegui(
				'convert',
				[
					...[join(archivio, 'foto', foto.file), '-auto-orient', '-rotate', String(foto.rotazione)],
					...(url.searchParams.has('intera') ? [] : ['-resize', '2000x2000>']),
					...['-strip', '-quality', '85', 'jpg:-']
				],
				{ encoding: 'buffer', maxBuffer: 1 << 26 }
			);
			return rispondi(200, 'image/jpeg', stdout);
		}
		if (req.method === 'GET' && url.pathname === '/domande')
			return rispondi(200, 'application/json', JSON.stringify(domande(letti, conti)));
		if (req.method !== 'POST') return testo(404, 'no');
		if (req.headers['content-type'] !== 'application/json') return testo(415, 'no');
		let corpo = '';
		for await (const pezzo of req) corpo += pezzo;
		if (url.pathname === '/rispondi') {
			const r = JSON.parse(corpo) as Record<string, string>;
			if (r.conto) {
				if (!noti.persone.includes(r.persona)) return testo(400, 'scegli una persona');
				if (!noti.fondi.includes(r.fondo)) return testo(400, 'scegli il fondo su cui è addebitata');
				intestatari[r.conto] = r.persona;
				fondiCarte[r.conto] = r.fondo;
				scrivi('intestatari.json', intestatari);
				scrivi('fondi-carte.json', fondiCarte);
			} else if (r.chiaveRiscontro && (r.risposta === 'si' || r.risposta === 'no')) {
				riscontri[r.chiaveRiscontro] = r.risposta;
				scrivi('riscontri.json', riscontri);
			} else if (r.chiaveContanti && (r.contanti === 'true' || r.contanti === 'false')) {
				contanti[r.chiaveContanti] = r.contanti === 'true';
				scrivi('contanti.json', contanti);
			} else if (r.valuta) {
				const stato = calcola(risposte, noti, letti, conti);
				if (!stato.daValutare.some((s) => s.id === r.valuta))
					return testo(404, 'spesa non trovata: ricarica la pagina');
				const { cosa, categoria = '', da = '', a = '' } = r;
				if (!['spesa', 'passaggio', 'elimina'].includes(cosa))
					return testo(400, 'scegli che cosa farne');
				if (cosa === 'spesa' && !categoria) return testo(400, 'manca la categoria');
				if (
					cosa === 'passaggio' &&
					(!noti.fondi.includes(da) || !noti.fondi.includes(a) || da === a)
				)
					return testo(400, 'scegli due fondi diversi');
				valutate[r.valuta] =
					cosa === 'spesa'
						? { cosa, categoria }
						: cosa === 'passaggio'
							? { cosa, da, a }
							: { cosa: 'elimina' };
				scrivi('valutate.json', valutate);
			} else if (r.chiave && (r.risposta === 'stessa' || r.risposta === 'diverse')) {
				doppioni[r.chiave] = r.risposta;
				scrivi('doppioni.json', doppioni);
			} else if (r.gruppo || r.spesa) {
				const { categoria = '', persona = '', fondo = '', esercente = '' } = r;
				if (persona && !noti.persone.includes(persona)) return testo(400, 'scegli una persona');
				if (fondo && !noti.fondi.includes(fondo)) return testo(400, 'scegli un fondo');
				if (categoria.length > 60 || esercente.length > 120) return testo(400, 'nome troppo lungo');
				// una categoria nuova va voluta: un errore di battitura ne creerebbe una per sbaglio
				const stato = calcola(risposte, noti, letti, conti);
				const uguale = categorieNote(stato).find(
					(c) => c.toLowerCase() === categoria.toLowerCase()
				);
				const cosa = r.cosa as Cosa | undefined;
				if (categoria && !uguale && !r.nuova && cosa !== 'entrata' && cosa !== 'passaggio')
					return testo(409, `La categoria "${categoria}" non esiste ancora. La aggiungo?`);
				const scelta = { categoria: uguale ?? categoria, persona, fondo };
				const gruppi = stato.gruppi([...stato.nuove, ...stato.vecchie, ...stato.conti]);
				if (r.gruppo) {
					const g = gruppi.find((x) => x.chiave === r.gruppo);
					if (!g) return testo(404, 'negozio non trovato: ricarica la pagina');
					const { tipo } = g.spese[0];
					const spese = g.spese.map((s) => s.chiave);
					if (tipo === 'cc' || tipo === 'ce') {
						if (!cosa || !['spesa', 'entrata', 'passaggio'].includes(cosa))
							return testo(400, 'scegli che cos’è');
						if (cosa === 'spesa' && (!esercente || !categoria))
							return testo(400, 'mancano negozio o categoria');
						if (cosa === 'passaggio' && !fondo) return testo(400, 'scegli l’altro fondo');
						const fonte = (r.fonte ?? '').slice(0, 60);
						negozi[r.gruppo] =
							cosa === 'spesa'
								? { esercente, ...scelta, fondo: '', cosa, spese }
								: cosa === 'entrata'
									? { esercente: '', categoria: '', persona, fondo: '', fonte, cosa, spese }
									: { esercente: '', categoria: '', persona: '', fondo, cosa, spese };
						scrivi('negozi.json', negozi);
						return testo(200, 'ok');
					}
					if (!esercente && tipo !== 'vec') return testo(400, 'manca il negozio');
					if (!categoria) return testo(400, 'manca la categoria');
					if (!persona && tipo === 'doc') return testo(400, 'scegli una persona');
					negozi[r.gruppo] = { esercente, ...scelta, spese };
					scrivi('negozi.json', negozi);
				} else {
					if (!gruppi.some((g) => g.spese.some((s) => s.chiave === r.spesa)))
						return testo(404, 'spesa non trovata: ricarica la pagina');
					if (categoria || persona || fondo) eccezioni[r.spesa] = scelta;
					else delete eccezioni[r.spesa];
					scrivi('eccezioni.json', eccezioni);
				}
			} else return testo(400, 'risposta non valida');
			return testo(200, 'ok');
		}
		if (url.pathname === '/salva') {
			const { id, ...dati } = JSON.parse(corpo) as Verificato & { id: string };
			const d = letti.find((x) => x.id === id);
			if (!d) return testo(404, 'documento non trovato');
			const v: Verificato = {
				...{ piva: '', esercente: '', ...dati },
				foto: d.foto.map((f) => f.file)
			};
			const e = errore(v);
			if (e) return testo(400, e);
			// una spesa già importata non deve sparire da qui o cambiare: resterebbe doppia nel database
			const nelDb = new Set(noti.spese.map((s) => s.id));
			const dopo = new Set(speseDi(d, 0, v).map((s) => s.chiave));
			if (
				speseDi(d, 0, verificati[id]).some(
					(s) => nelDb.has(idSpesa(s.chiave)) && !dopo.has(s.chiave)
				)
			)
				return testo(400, 'data o importo di una spesa già nel database: correggila nell’app');
			verificati[id] = v;
			scrivi('verificati.json', verificati);
			return testo(200, 'ok');
		}
		testo(404, 'no');
	} catch (e) {
		testo(500, e instanceof Error ? e.message : String(e));
	}
});
server.listen(PORTA, '127.0.0.1', () => console.log(`Apri http://127.0.0.1:${PORTA}`));
if (ASCOLTA)
	createServer((req, res) => server.emit('request', req, res)).listen(PORTA, ASCOLTA, () =>
		console.log(`Dal telefono, nella rete di casa: http://${ASCOLTA}:${PORTA}/?chiave=${CHIAVE}`)
	);
