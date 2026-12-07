// Pagina locale per controllare i documenti letti, con la foto accanto ai campi.
//
//   node tools/scontrini/verifica.ts <archivio>     → http://127.0.0.1:8095
//
// Salva in <archivio> solo quello che viene confermato: verificati.json (i documenti), intestatari.json (di chi
// è ogni carta o conto) e doppioni.json (le risposte sulle spese con stessa data e importo).
// Non scrive nel database.
// Risponde solo a questo PC. Le stesse variabili d'ambiente di documenti.ts per gli esercenti noti.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { coppieDoppie, type Voce } from './doppie.ts';
import { datiNoti, documenti, type DocumentoLetto } from './documenti.ts';

const esegui = promisify(execFile);
const PORTA = Number(process.env.PORTA ?? 8095);
const archivio = process.argv[2];
if (!archivio || !existsSync(archivio)) {
	console.error('Uso: node tools/scontrini/verifica.ts <archivio>');
	process.exit(1);
}

interface Verificato {
	esito: 'giusto' | 'scartato';
	foto: string[];
	tipo: string;
	data: string;
	totale: string;
	piva: string;
	esercente: string;
	/** estratti conto: "carta 1234" o "conto 1234"; manca in quelli confermati prima che ci fosse */
	conto?: string;
	movimenti: { data: string; descrizione: string; importo: string }[];
}
const carica = <T>(nome: string): Record<string, T> => {
	const file = join(archivio, nome);
	return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
};
function scrivi(nome: string, dati: unknown) {
	const file = join(archivio, nome);
	writeFileSync(file + '.tmp', JSON.stringify(dati, null, '\t') + '\n');
	renameSync(file + '.tmp', file);
}
const verificati = carica<Verificato>('verificati.json');
const intestatari = carica<string>('intestatari.json');
const doppioni = carica<'stessa' | 'diverse'>('doppioni.json');

const noti = await datiNoti();
const elenco = () => documenti(archivio, noti);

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

const contoDi = (d: DocumentoLetto) => verificati[d.id]?.conto ?? d.conto?.valore ?? '';

/** Le spese confermate: un documento, o ogni movimento di un estratto conto. */
function speseConfermate(letti: DocumentoLetto[]): (Voce & { testo: string; n: number })[] {
	const cent = (s: string) => Number(s.replace(',', ''));
	return letti.flatMap((d, i) => {
		const v = verificati[d.id];
		const n = i + 1;
		if (v?.esito !== 'giusto') return [];
		if (v.tipo !== 'estratto')
			return [{ rif: `doc:${d.id}`, data: v.data, cent: cent(v.totale), n, testo: v.esercente }];
		const visti = new Map<string, number>();
		return v.movimenti.map((m) => {
			const uguale = `${m.data} ${m.importo}`;
			const volta = (visti.get(uguale) ?? 0) + 1;
			visti.set(uguale, volta);
			const rif = `mov:${d.id}:${volta}`;
			return { rif, data: m.data, cent: cent(m.importo), n, testo: m.descrizione };
		});
	});
}

/** Le domande in cima alla pagina: di chi è ogni carta, e le possibili spese doppie. */
function domande(letti: DocumentoLetto[]) {
	const estratti = letti
		.map((d, i) => ({ d, n: i + 1, conto: contoDi(d) }))
		.filter(({ d, conto }) => {
			const v = verificati[d.id];
			return conto && v?.esito !== 'scartato' && (v?.tipo ?? d.tipo) === 'estratto';
		});
	let aperte = 0;
	const conti = [...Map.groupBy(estratti, (e) => e.conto)].map(([conto, suoi]) => {
		const deciso = intestatari[conto];
		const nomi = new Set(suoi.flatMap(({ d }) => d.intestatario?.valore ?? []));
		const proposto = deciso ?? (nomi.size === 1 ? [...nomi][0] : '');
		if (!deciso) aperte++;
		return `<li class="${deciso ? '' : 'dubbio'}" data-conto="${esc(conto)}"><b>${esc(conto)}</b> <span>${suoi
			.map(({ n }) => `<a href="#d${n}">n. ${n}</a>`)
			.join(
				', '
			)}</span> <select aria-label="Intestatario di ${esc(conto)}"><option value="">di chi è?</option>${noti.persone
			.map((p) => `<option${p === proposto ? ' selected' : ''}>${esc(p)}</option>`)
			.join(
				''
			)}</select> <button type="button" class="intesta">${deciso ? 'Cambia' : 'Conferma'}</button></li>`;
	});

	const nelDb = noti.spese.map((s) => ({
		rif: `db:${s.id}`,
		data: s.data,
		cent: s.importo_cent,
		n: 0,
		testo: [s.esercente, s.descrizione, s.persona].filter(Boolean).join(' · ')
	}));
	const voce = (v: { n: number; testo: string }) =>
		`<span>${v.n ? `<a href="#d${v.n}">documento n. ${v.n}</a>` : '<i>già nel database</i>'}: ${esc(v.testo)}</span>`;
	const coppie = coppieDoppie([...speseConfermate(letti), ...nelDb]).map((c) => {
		const r = doppioni[c.chiave];
		if (!r) aperte++;
		const bottone = (valore: string, testo: string) =>
			`<button type="button" data-risposta="${valore}" aria-pressed="${r === valore}">${testo}</button>`;
		const [anno, mese, giorno] = c.a.data.split('-');
		return `<li class="${r ? '' : 'dubbio'}" data-chiave="${esc(c.chiave)}"><b>${giorno}/${mese}/${anno} · ${euro(c.a.cent)} €</b> ${voce(c.a)} ${voce(c.b)} ${bottone('stessa', 'È la stessa spesa')} ${bottone('diverse', 'Sono due spese')}</li>`;
	});
	const html =
		(conti.length ? `<h2>Di chi sono le carte e i conti</h2><ul>${conti.join('')}</ul>` : '') +
		(coppie.length
			? `<h2>Stessa data e stesso importo: è una spesa sola?</h2><ul>${coppie.join('')}</ul>`
			: '');
	const di = Object.fromEntries(estratti.map(({ d, conto }) => [d.id, intestatari[conto] ?? '']));
	return { html, aperte, di };
}

const STILE = `#domande{margin:20px;padding:4px 20px;background:#fff;border-radius:12px}#domande:empty{display:none}#domande ul{list-style:none;padding:0}#domande li{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px;border-left:4px solid #10b981;margin:6px 0}#domande li.dubbio{border-color:#f59e0b;background:#fffbeb}#domande select{width:auto}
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
@media(max-width:900px){article{grid-template-columns:1fr}}`;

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
	const d=await r.json();document.querySelector('#domande').innerHTML=d.html;
	document.querySelector('#aperte').textContent=d.aperte?d.aperte+(d.aperte===1?' domanda per te':' domande per te'):'nessuna domanda aperta';
	for(const a of document.querySelectorAll('article')){const p=d.di[a.dataset.id];a.querySelector('.di').textContent=p?'di '+p:''}
}
async function rispondi(dati){
	const r=await fetch('/rispondi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(dati)}).catch(()=>null);
	if(!r||!r.ok)alert('Non salvato: '+(r?await r.text():'il programma è spento'));else await chiedi();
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
	if(e.target.matches('.intesta')){const l=e.target.closest('li');rispondi({conto:l.dataset.conto,persona:l.querySelector('select').value})}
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
		// solo questo PC, anche contro pagine web che provano a chiamare questo indirizzo
		if (![`127.0.0.1:${PORTA}`, `localhost:${PORTA}`].includes(req.headers.host ?? ''))
			return testo(403, 'no');
		const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORTA}`);
		const letti = elenco();
		if (req.method === 'GET' && url.pathname === '/') {
			const pagina = `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Verifica scontrini</title><style>${STILE}</style>
<header>Verificati <b id="conta"></b> · <a href="#domande" id="aperte"></a> · in giallo i campi da controllare · clic sulla foto per ingrandire, trascina per spostarti, rotella per regolare</header>
<datalist id="noti">${noti.esercenti.map((e) => `<option value="${esc(e.nome)}">`).join('')}</datalist>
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
			return rispondi(200, 'application/json', JSON.stringify(domande(letti)));
		if (req.method !== 'POST') return testo(404, 'no');
		if (req.headers['content-type'] !== 'application/json') return testo(415, 'no');
		let corpo = '';
		for await (const pezzo of req) corpo += pezzo;
		if (url.pathname === '/rispondi') {
			const r = JSON.parse(corpo) as Record<string, string>;
			if (r.conto) {
				if (!noti.persone.includes(r.persona)) return testo(400, 'scegli una persona');
				intestatari[r.conto] = r.persona;
				scrivi('intestatari.json', intestatari);
			} else if (r.chiave && (r.risposta === 'stessa' || r.risposta === 'diverse')) {
				doppioni[r.chiave] = r.risposta;
				scrivi('doppioni.json', doppioni);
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
