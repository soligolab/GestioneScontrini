// Pagina locale per controllare i documenti letti, con la foto accanto ai campi.
//
//   node tools/scontrini/verifica.ts <archivio>     → http://127.0.0.1:8095
//
// Salva in <archivio>/verificati.json solo quello che viene confermato. Non scrive nel database.
// Risponde solo a questo PC. Le stesse variabili d'ambiente di documenti.ts per gli esercenti noti.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { documenti, esercentiNoti, type DocumentoLetto } from './documenti.ts';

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
	movimenti: { data: string; descrizione: string; importo: string }[];
}
const FILE = join(archivio, 'verificati.json');
const verificati: Record<string, Verificato> = existsSync(FILE)
	? JSON.parse(readFileSync(FILE, 'utf8'))
	: {};

const noti = await esercentiNoti();
const elenco = () => documenti(archivio, noti);

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const euro = (c: number | null | undefined) =>
	c == null ? '' : (c / 100).toFixed(2).replace('.', ',');

const CAMPI = [
	['tipo', 'Tipo'],
	['data', 'Data'],
	['totale', 'Totale'],
	['esercente', 'Esercente'],
	['piva', 'P.IVA']
] as const;

function scheda(d: DocumentoLetto, i: number): string {
	const v = verificati[d.id];
	const letto = {
		tipo: d.tipo,
		data: d.data?.valore ?? '',
		totale: euro(d.totale_cent?.valore),
		esercente: d.esercente?.valore ?? '',
		piva: d.piva?.valore ?? ''
	};
	const sicuri = {
		tipo: d.tipo !== 'altro',
		data: !!d.data?.sicuro,
		totale: !!d.totale_cent?.sicuro,
		esercente: !!d.esercente?.sicuro,
		piva: !!d.piva?.sicuro
	};
	const estratto = d.tipo === 'estratto';
	const campi = CAMPI.filter(([c]) => !estratto || !['esercente', 'piva'].includes(c)).map(
		([c, etichetta]) => {
			const valore = esc(v?.[c] ?? letto[c]);
			const input =
				c === 'tipo'
					? `<select name="tipo">${['scontrino', 'fattura', 'estratto', 'avviso', 'altro']
							.map((t) => `<option${t === valore ? ' selected' : ''}>${t}</option>`)
							.join('')}</select>`
					: `<input name="${c}" ${c === 'data' ? 'type="date"' : ''} ${c === 'esercente' ? 'list="noti"' : ''} value="${valore}">`;
			return `<label class="${v || sicuri[c] ? '' : 'dubbio'}">${etichetta}${input}</label>`;
		}
	);
	const movimenti =
		v?.movimenti ?? d.movimenti.map((m) => ({ ...m, importo: euro(m.importo_cent) }));
	const tabella = !estratto
		? ''
		: `<p class="${d.quadra || v ? 'ok' : 'attenzione'}">${d.movimenti.length} movimenti: ${
				d.quadra
					? 'la somma è quella della banca'
					: 'la somma NON torna, ne manca o è sbagliato qualcuno'
			}</p><table>${movimenti
				.map(
					(m, j) => `<tr class="${v || d.movimenti[j]?.sicuro ? '' : 'dubbio'}">
					<td><input type="date" data-m="data" value="${esc(m.data)}"></td>
					<td><input data-m="descrizione" value="${esc(m.descrizione)}"></td>
					<td><input data-m="importo" class="num" value="${esc(m.importo)}"></td>
					<td><button type="button" class="togli" title="Togli la riga">×</button></td></tr>`
				)
				.join('')}</table><button type="button" class="riga">+ riga</button>`;
	return `<article data-id="${esc(d.id)}" class="${v ? v.esito : ''}">
	<div class="foto">${d.foto
		.map((f) => {
			const url = `/foto/${encodeURIComponent(f.file)}?r=${f.rotazione}`;
			return `<a href="${esc(url)}" target="_blank"><img loading="lazy" src="${esc(url)}" alt=""></a>`;
		})
		.join('')}</div>
	<form><h2>${i + 1}. ${esc(d.tipo)} <small>${d.foto.length} foto</small> <b class="stato">${v ? esc(v.esito) : ''}</b></h2>
	${campi.join('')}${tabella}
	<p><button>Giusto, salva</button> <button type="button" class="scarta">Non è una spesa</button></p></form></article>`;
}

const STILE = `body{font:16px system-ui;margin:0;background:#f1f5f9;color:#0f172a}header{padding:12px 20px;background:#0f766e;color:#fff;position:sticky;top:0}
article{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;background:#fff;margin:20px;padding:16px;border-radius:12px;border-left:8px solid #f59e0b}
article.giusto{border-color:#10b981}article.scartato{border-color:#94a3b8}article.scartato form{opacity:.6}
.foto{display:flex;gap:8px;overflow-x:auto;max-height:80vh}.foto img{max-height:78vh;border-radius:6px}
label{display:grid;grid-template-columns:90px 1fr;margin:8px 0;align-items:center}input,select{font:inherit;padding:6px;border:1px solid #cbd5e1;border-radius:6px;width:100%;box-sizing:border-box}
.dubbio input,.dubbio select{background:#fef3c7;border-color:#f59e0b}table{width:100%;border-spacing:2px}td:nth-child(1){width:150px}td:nth-child(3){width:100px}td:nth-child(4){width:30px}.num{text-align:right}
button{font:inherit;padding:8px 14px;border:0;border-radius:8px;background:#e2e8f0;cursor:pointer}form p button:first-child{background:#0f766e;color:#fff}.ok{color:#047857}.attenzione{color:#b45309;font-weight:600}
@media(max-width:900px){article{grid-template-columns:1fr}}`;

const SCRIPT = `
const conta=()=>{document.querySelector('#conta').textContent=document.querySelectorAll('article.giusto,article.scartato').length+' / '+document.querySelectorAll('article').length};
async function salva(a,esito){
	const f=a.querySelector('form'),d={esito,id:a.dataset.id,movimenti:[]};
	for(const e of f.elements)if(e.name)d[e.name]=e.value.trim();
	for(const r of f.querySelectorAll('tr')){const m={};for(const e of r.querySelectorAll('[data-m]'))m[e.dataset.m]=e.value.trim();d.movimenti.push(m)}
	const r=await fetch('/salva',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}).catch(()=>null);
	if(!r||!r.ok){alert('Non salvato: '+(r?await r.text():'il programma è spento'));return}
	a.className=esito;a.querySelector('.stato').textContent=esito;a.querySelectorAll('.dubbio').forEach(e=>e.classList.remove('dubbio'));conta();
	if(a.nextElementSibling)a.nextElementSibling.scrollIntoView({behavior:'smooth'});
}
document.addEventListener('submit',e=>{e.preventDefault();salva(e.target.closest('article'),'giusto')});
document.addEventListener('click',e=>{
	if(e.target.matches('.scarta'))salva(e.target.closest('article'),'scartato');
	if(e.target.matches('.togli'))e.target.closest('tr').remove();
	if(e.target.matches('.riga'))e.target.previousElementSibling.insertAdjacentHTML('beforeend','<tr><td><input type="date" data-m="data"></td><td><input data-m="descrizione"></td><td><input data-m="importo" class="num"></td><td><button type="button" class="togli">×</button></td></tr>');
});conta();`;

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const IMPORTO = /^-?\d+,\d{2}$/;

/** null se va bene, altrimenti cosa correggere. */
function errore(v: Verificato): string | null {
	if (v.esito === 'scartato') return null;
	if (!DATA.test(v.data)) return 'manca la data';
	if (!IMPORTO.test(v.totale)) return 'il totale va scritto come 12,50';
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
<header>Verificati <b id="conta"></b> · in giallo i campi da controllare</header>
<datalist id="noti">${noti.map((e) => `<option value="${esc(e.nome)}">`).join('')}</datalist>
${letti.map(scheda).join('')}<script>${SCRIPT}</script></html>`;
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
					...['-resize', '2000x2000>', '-strip', '-quality', '85', 'jpg:-']
				],
				{ encoding: 'buffer', maxBuffer: 1 << 26 }
			);
			return rispondi(200, 'image/jpeg', stdout);
		}
		if (req.method === 'POST' && url.pathname === '/salva') {
			if (req.headers['content-type'] !== 'application/json') return testo(415, 'no');
			let corpo = '';
			for await (const pezzo of req) corpo += pezzo;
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
			writeFileSync(FILE + '.tmp', JSON.stringify(verificati, null, '\t') + '\n');
			renameSync(FILE + '.tmp', FILE);
			return testo(200, 'ok');
		}
		testo(404, 'no');
	} catch (e) {
		testo(500, e instanceof Error ? e.message : String(e));
	}
});
server.listen(PORTA, '127.0.0.1', () => console.log(`Apri http://127.0.0.1:${PORTA}`));
