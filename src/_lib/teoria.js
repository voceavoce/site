// Capitoli di teoria (content/teoria/*.json): caricamento e VALIDAZIONE a build. Un capitolo sbagliato ferma la
// build: meglio un errore chiaro adesso che un quiz con la risposta giusta fuori dalle opzioni sul sito.
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { leggiParametri, parametriDa } from "../assets/js/gioco/strumento-lib.js";

const ID = /^[a-z0-9-]{1,40}$/;
const TIPI = new Set(["scelta", "ascolto"]);

/**
 * Problemi del pacchetto delle note delle clip (content/teoria/clip/<set>.json, scritto da `job_teoria_audio --note-json`):
 * [inizio_ms, durata_ms, midi, velocita'?] interi, in ordine, e una durata che chiude dopo l'ultimo inizio. La velocita'
 * (1-127, capp. 1 e 3: intensita' e accenti) e' facoltativa. `strumento` (del pacchetto o della clip) deve essere uno
 * strumento del sito: `strumenti` = elenco degli id noti (null = non si controlla). Pura.
 */
export function problemiClip(pacchetto, nome = "clip", strumenti = null) {
  const p = [];
  if (!pacchetto || pacchetto.schema !== 1 || typeof pacchetto.clip !== "object" || !pacchetto.clip) return [`${nome}: pacchetto non valido (schema 1)`];
  const noto = (x) => x === undefined || (typeof x === "string" && (!strumenti || strumenti.includes(x)));
  if (!noto(pacchetto.strumento)) p.push(`${nome}: strumento ${pacchetto.strumento} sconosciuto`);
  for (const [id, c] of Object.entries(pacchetto.clip)) {
    const err = (m) => p.push(`${nome}/${id}: ${m}`);
    if (!ID.test(id)) err("id non valido");
    if (!noto(c?.strumento)) err(`strumento ${c.strumento} sconosciuto (strumenti del sito: ${(strumenti || []).join(", ")})`);
    const note = c?.note;
    if (!Array.isArray(note) || !note.length) { err("nessuna nota"); continue; }
    if (note.some((n) => !Array.isArray(n) || n.length < 3 || n.length > 4 || !n.every(Number.isInteger) || n[0] < 0 || n[1] <= 0 || n[2] < 21 || n[2] > 108 || (n.length === 4 && (n[3] < 1 || n[3] > 127)))) err("nota non valida ([inizio_ms, durata_ms, midi, velocita'?] interi, midi 21-108, velocita' 1-127)");
    else if (note.some((n, i) => i && n[0] < note[i - 1][0])) err("note non in ordine di inizio");
    else if (!Number.isInteger(c.durata_ms) || c.durata_ms <= Math.max(...note.map((n) => n[0] + n[1])) - 1) err("durata_ms non copre le note");
  }
  return p;
}

/**
 * Problemi del riquadro «Nel repertorio» di una sezione: titolo e testo; se c'e' `brano` (slug del catalogo) servono anche
 * `voce` (codice della voce, es. "T") e `battuta` (numero intero, quello stampato in partitura). `cercaBrano(slug)` ritorna
 * `{ voci: ["S","A",...], battute: ["1","2",...] | null }` o null se il brano non c'e': senza `cercaBrano` si controlla solo
 * la forma. `err(msg)` raccoglie i problemi. Pura.
 */
export function problemiRepertorio(r, err, cercaBrano = null) {
  if (!r.titolo || !r.testo) err("titolo o testo mancanti");
  if (r.brano === undefined) {
    if (r.voce !== undefined || r.battuta !== undefined) err("voce e battuta servono solo con «brano»");
    return;
  }
  if (!/^[a-z0-9][a-z0-9-]{0,120}$/.test(String(r.brano))) { err(`brano «${r.brano}»: slug non valido`); return; }
  if (typeof r.voce !== "string" || !/^[A-Z0-9]{1,4}$/.test(r.voce)) err(`brano ${r.brano}: «voce» deve essere il codice della voce (es. "T")`);
  if (!Number.isInteger(r.battuta) || r.battuta < 1) err(`brano ${r.brano}: «battuta» deve essere un numero intero da 1 in su`);
  if (!cercaBrano) return;
  const b = cercaBrano(r.brano);
  if (!b) { err(`brano ${r.brano}: non e' nel catalogo (content/generated/brani)`); return; }
  if (typeof r.voce === "string" && !b.voci.includes(r.voce)) err(`brano ${r.brano}: voce ${r.voce} inesistente (voci: ${b.voci.join(", ") || "nessuna"})`);
  if (Number.isInteger(r.battuta) && b.battute && !b.battute.includes(String(r.battuta))) err(`brano ${r.brano}: battuta ${r.battuta} assente nel sync.json del player`);
}

// Testo che non deve MAI arrivare sulla pagina: segnaposto non risolti, valori «vuoti» stampati, appunti di lavoro.
export const SEGNAPOSTO = /\{\{|\}\}|\{%|%\}|\$\{|\bundefined\b|\bnull\b|\bNaN\b|\[object|\bTODO\b|\bXXX\b|\bFIXME\b|\bTBD\b|\?\?\?/;

/** Tutte le stringhe di un valore JSON con il loro percorso: [[percorso, testo]]. Pura. */
export function stringhe(v, via = "") {
  if (typeof v === "string") return [[via, v]];
  if (Array.isArray(v)) return v.flatMap((x, i) => stringhe(x, `${via}[${i}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => stringhe(x, via ? `${via}.${k}` : k));
  return [];
}

/**
 * Problemi della `figura` di una sezione: {id, alt, didascalia}. L'immagine (SVG di notazione, job_teoria_figure della pipeline)
 * sta in /teoria/figure/<capitolo>/<id>.svg; `figuraEsiste(capitolo, id)` dice se c'e' ed e' un SVG valido. Il testo
 * alternativo descrive cio' che si vede (almeno 20 caratteri), la didascalia lo spiega: sono due cose diverse. Pura.
 */
export function problemiFigura(f, capId, err, figuraEsiste = () => true) {
  if (!f || typeof f !== "object") { err("figura non valida"); return; }
  if (!ID.test(f.id || "")) err(`figura ${f.id}: id non valido`);
  if (typeof f.alt !== "string" || f.alt.trim().length < 20) err(`figura ${f.id}: «alt» mancante o troppo corto (descrivi cosa si vede)`);
  if (typeof f.didascalia !== "string" || !f.didascalia.trim()) err(`figura ${f.id}: didascalia mancante`);
  if (typeof f.alt === "string" && f.alt.trim() === String(f.didascalia || "").trim()) err(`figura ${f.id}: alt e didascalia identici`);
  if (ID.test(f.id || "") && !figuraEsiste(capId, f.id)) err(`figura ${f.id}: manca src/static${percorsoFigura(capId, f.id)} (o non e' un SVG valido)`);
}

/**
 * Problemi del link di una sezione: interno a /teoria/; l'indirizzo dello strumento di allenamento puo' portare le sue scelte
 * (`/teoria/strumento/?metro=1&bpm=60&batt=2`: metronomo acceso in 2 a 60), ma solo nella forma che lo strumento stesso
 * scrive (leggiParametri -> parametriDa): un parametro sbagliato o fuori gamma lo strumento lo ignorerebbe in silenzio, e il
 * capitolo prometterebbe un metronomo che non c'e'. Pura.
 */
export function problemiLink(link, err, linkEsiste = () => true) {
  const m = /^(\/teoria\/[a-z0-9-]*\/?)(?:\?([a-z0-9=&,-]+))?$/.exec(link?.href || "");
  if (!link?.testo || !m) { err("link non valido (testo e href interno a /teoria/)"); return; }
  if (!linkEsiste(m[1])) { err(`link ${link.href} non porta a nessuna pagina`); return; }
  if (m[2] === undefined) return;
  if (m[1] !== "/teoria/strumento/") { err(`link ${link.href}: i parametri valgono solo per /teoria/strumento/`); return; }
  const canonico = parametriDa(leggiParametri(`?${m[2]}`));
  if (canonico !== m[2]) err(`link ${link.href}: parametri dello strumento non validi o non nella sua forma (lo strumento capirebbe «${canonico || "niente"}»)`);
}

/** Indirizzo pubblico di una figura. Pura. */
export const percorsoFigura = (capitolo, id) => `/teoria/figure/${capitolo}/${id}.svg`;

/** Problemi di un capitolo (vuoto = a posto). `clipEsiste(id)`: l'MP3 c'e' (non vuoto); `noteEsistono(id)`: ci sono le note per gli
 * strumenti; `cercaBrano(slug)`: il brano del riquadro «Nel repertorio» (vedi problemiRepertorio; null = solo la forma);
 * `figuraEsiste(capitolo, id)`: l'SVG della figura c'e'; `linkEsiste(href)`: un link interno porta a una pagina che esiste. Pura. */
export function problemiCapitolo(c, clipEsiste = () => true, noteEsistono = () => true, cercaBrano = null, figuraEsiste = () => true, linkEsiste = () => true) {
  const p = [];
  const err = (m) => p.push(`${c?.id ?? "?"}: ${m}`);
  if (!c || typeof c !== "object") return ["capitolo non valido"];
  if (!ID.test(c.id || "")) err("id non valido");
  if (!c.titolo) err("titolo mancante");
  if (!["bozza", "rivisto", "pubblicato"].includes(c.stato_revisione)) err(`stato_revisione ${c.stato_revisione}`);
  if (!Array.isArray(c.sezioni) || !c.sezioni.length) err("nessuna sezione");
  const sez = new Set();
  for (const s of c.sezioni || []) {
    if (!ID.test(s.id || "") || sez.has(s.id)) err(`sezione ${s.id}: id non valido o doppio`);
    sez.add(s.id);
    if (!s.titolo || !(s.paragrafi || []).length) err(`sezione ${s.id}: senza titolo o testo`);
    if (s.link) problemiLink(s.link, (m) => err(`sezione ${s.id}: ${m}`), linkEsiste);
    const viste = new Set();
    for (const cl of s.clip || []) {
      if (!ID.test(cl?.id || "")) { err(`sezione ${s.id}: clip senza id valido`); continue; }
      if (viste.has(cl.id)) err(`sezione ${s.id}: clip ${cl.id} ripetuta`);
      viste.add(cl.id);
      if (!cl.didascalia) err(`sezione ${s.id}: clip ${cl.id} senza didascalia`);
      if (cl.tastiera !== undefined && typeof cl.tastiera !== "boolean") err(`sezione ${s.id}: clip ${cl.id}: «tastiera» deve essere true o false`);
      if (!clipEsiste(cl.id)) err(`sezione ${s.id}: clip ${cl.id} inesistente`);
      if (!noteEsistono(cl.id)) err(`sezione ${s.id}: clip ${cl.id} senza note (content/teoria/clip)`);
    }
    if (s.figura !== undefined) problemiFigura(s.figura, c.id, (m) => err(`sezione ${s.id}: ${m}`), figuraEsiste);
    if (s.repertorio) problemiRepertorio(s.repertorio, (m) => err(`sezione ${s.id}, repertorio: ${m}`), cercaBrano);
  }
  if (!Array.isArray(c.domande) || c.domande.length < 8) err("servono almeno 8 domande per una sessione");
  const q = new Set();
  for (const d of c.domande || []) {
    if (!ID.test(d.id || "") || q.has(d.id)) err(`domanda ${d.id}: id non valido o doppio`);
    q.add(d.id);
    if (!TIPI.has(d.tipo)) err(`domanda ${d.id}: tipo ${d.tipo}`);
    if (![1, 2, 3].includes(d.livello)) err(`domanda ${d.id}: livello ${d.livello}`);
    if (!d.testo || !d.spiegazione) err(`domanda ${d.id}: testo o spiegazione mancanti`);
    if (!Array.isArray(d.opzioni) || d.opzioni.length < 2 || d.opzioni.length > 5 || new Set(d.opzioni).size !== d.opzioni.length) err(`domanda ${d.id}: opzioni non valide (2-5, senza doppioni)`);
    else if (!Number.isInteger(d.giusta) || d.giusta < 0 || d.giusta >= d.opzioni.length) err(`domanda ${d.id}: «giusta» fuori dalle opzioni`);
    if (d.tipo === "ascolto" && !(d.clip || []).length) err(`domanda ${d.id}: ascolto senza clip`);
    if (d.tipo === "scelta" && (d.clip || []).length) err(`domanda ${d.id}: le clip servono solo alle domande d'ascolto`);
    if (Array.isArray(d.opzioni) && d.opzioni.some((o) => typeof o !== "string" || !o.trim())) err(`domanda ${d.id}: opzione vuota`);
    for (const cl of d.clip || []) {
      if (!clipEsiste(cl)) err(`domanda ${d.id}: clip ${cl} inesistente`);
      if (!noteEsistono(cl)) err(`domanda ${d.id}: clip ${cl} senza note (content/teoria/clip)`);
    }
  }
  for (const liv of [1, 2, 3]) if (!(c.domande || []).some((d) => d.livello === liv)) err(`nessuna domanda di livello ${liv}`);
  const testi = new Set();
  for (const d of c.domande || []) {
    if (d.testo && testi.has(d.testo)) err(`domanda ${d.id}: stesso testo di un'altra domanda`);
    testi.add(d.testo);
  }
  for (const k of ["sintesi", "descrizione"]) if (typeof c[k] !== "string" || !c[k].trim()) err(`«${k}» mancante`);
  if (!Number.isInteger(c.durata_lettura_min) || c.durata_lettura_min < 1 || c.durata_lettura_min > 30) err("«durata_lettura_min» non valida (1-30)");
  if (!Array.isArray(c.obiettivi) || !c.obiettivi.length) err("nessun obiettivo");
  for (const [via, t] of stringhe(c)) {
    if (SEGNAPOSTO.test(t)) err(`testo con segnaposto o valore vuoto in ${via}: «${t.slice(0, 60)}»`);
    if (t !== t.trim() || /\s{2,}/.test(t)) err(`spazi in piu' in ${via}`);
    if (t.includes("\uFFFD")) err(`carattere U+FFFD in ${via}`);
  }
  return p;
}

/**
 * `cercaBrano` che legge il catalogo dal disco: voci da content/generated/brani/<slug>.json (tutte, anche quelle in
 * uscita), numeri di battuta da content/player/<slug>/sync.json se il player c'e'.
 */
export function cercaBranoSuDisco(contentDir) {
  return (slug) => {
    const pb = path.join(contentDir, "generated", "brani", `${slug}.json`);
    if (!existsSync(pb)) return null;
    const g = JSON.parse(readFileSync(pb, "utf8"));
    const ps = path.join(contentDir, "player", slug, "sync.json");
    const battute = existsSync(ps) ? JSON.parse(readFileSync(ps, "utf8")).battute.map((x) => String(x.numero)) : null;
    return { voci: (g.voci || []).map((v) => v.voce), battute };
  };
}

// --- «Nel repertorio»: il punto esatto nel video-lezione -------------------------------------------------------------
// Verificato sull'Ave verum di Mozart (tenore, 2026-12-06: render_meta del video e correlazione dell'audio del segmento
// «FULL TEMPO» con il mix del brano, scarto costante 3,50 s; le note si, la, sol, do# della battuta 32 cadono dove previsto).
// Nel capitolo «FULL TEMPO» (la tua parte a tempo, con l'accompagnamento) c'e' prima la card della sezione (4 s), poi
// l'audio del brano SENZA il lead-in di 0,5 s che il sync.json del player invece conserva. Quindi:
//   secondo nel video = inizio del capitolo + 4 - 0,5 + t della battuta nel sync.json.
// La regola vale se il capitolo dura card + brano (nessun count-in): se non torna, il punto e' solo «circa».
export const CAPITOLO_A_TEMPO = "FULL TEMPO";
export const CARD_SEZIONE_SEC = 4.0;
export const LEAD_IN_SEC = 0.5;
const TOLLERANZA_SEC = 1.5; // i capitoli di YouTube sono arrotondati al secondo
const ANTICIPO = { esatto: 3, circa: 5 }; // si apre un po' prima: si sente arrivare il passaggio

/**
 * Secondo del video-lezione (capitolo «FULL TEMPO») da cui aprire il video per sentire la battuta `numero`.
 * `capitoli`: [{sec, label|titolo}] della voce; `sync`: sync.json del player. Ritorna
 * `{ sec, battutaSec, esatto, capitolo }` oppure null se mancano il capitolo o la battuta. Pura.
 */
export function momentoVideo(capitoli, sync, numero) {
  if (!Array.isArray(capitoli) || !sync?.battute?.length) return null;
  const nome = (c) => String(c.label ?? c.titolo ?? "");
  const k = capitoli.findIndex((c) => nome(c).startsWith(CAPITOLO_A_TEMPO));
  const b = sync.battute.find((x) => String(x.numero) === String(numero));
  if (k < 0 || !b || !Number.isFinite(capitoli[k].sec)) return null;
  const inizio = capitoli[k].sec;
  const battutaSec = inizio + CARD_SEZIONE_SEC - LEAD_IN_SEC + b.t;
  const dopo = capitoli[k + 1]?.sec;
  const esatto = Number.isFinite(dopo) && Math.abs(dopo - inizio - (CARD_SEZIONE_SEC + sync.fine - LEAD_IN_SEC)) <= TOLLERANZA_SEC;
  const sec = Math.max(inizio, Math.floor(battutaSec - (esatto ? ANTICIPO.esatto : ANTICIPO.circa)));
  return { sec, battutaSec, esatto, capitolo: nome(capitoli[k]) };
}

/** "11:09" (oltre l'ora "1:02:03"). Pura. */
export function orologio(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/**
 * Collegamenti del riquadro «Nel repertorio», calcolati a build dai dati (mai numeri scritti a mano):
 *   video    {url, sec, orologio, esatto} solo se la voce e' GIA' pubblicata (piece.voci del catalogo contiene solo le visibili);
 *   player   URL del player di studio gia' alla battuta e con la voce, solo se il player e' collegabile (studio.linked);
 *   brano    URL della scheda, solo se il brano ha almeno un video uscito (non noindex);
 *   inArrivo data ISO di uscita del video della voce, se e' programmato;
 *   altri    {url, nome, n}: altri brani usciti dello stesso compositore.
 * `url(sezione, slug)` costruisce gli indirizzi (routeUrl). Pura.
 */
export function collegamentiRepertorio(r, { piece, sync = null, playerLinked = false, perCompositore = {}, url }) {
  if (!r?.brano || !piece) return null;
  const voce = (piece.voci || []).find((v) => v.voce === r.voce);
  const m = voce?.video_id ? momentoVideo(voce.capitoli, sync, r.battuta) : null;
  const altri = piece.compositore ? (perCompositore[piece.compositore.id] || []).filter((p) => p.slug !== piece.slug && !p.noindex) : [];
  return {
    titolo: piece.titolo_breve || piece.titolo,
    voce: r.voce,
    battuta: r.battuta,
    video: m ? { url: `https://www.youtube.com/watch?v=${encodeURIComponent(voce.video_id)}&t=${m.sec}s`, sec: m.sec, orologio: orologio(m.sec), esatto: m.esatto } : null,
    player: playerLinked && sync ? `${url("study", piece.slug)}?battuta=${r.battuta}&voce=${encodeURIComponent(r.voce)}` : null,
    brano: piece.noindex ? null : url("pieces", piece.slug),
    inArrivo: voce ? null : ((piece.vociInArrivo || []).find((v) => v.voce === r.voce)?.pubblica_dal ?? null),
    altri: altri.length ? { url: url("composers", piece.compositore.id), nome: piece.compositore.breve || piece.compositore.nome, n: altri.length } : null,
  };
}

// --- piu' capitoli ---------------------------------------------------------------------------------------------------
// Ogni capitolo ha il suo pacchetto di clip, content/teoria/clip/<pacchetto>.json, e i suoi MP3 in
// src/static/teoria/audio/<pacchetto>/<id>.mp3: il percorso dell'MP3 si ricava dal pacchetto in cui sta la clip
// (campo `mp3` aggiunto al caricamento), mai scritto a mano nelle pagine o nel JS. Gli id delle clip restano unici in
// tutta la sezione: due pacchetti con lo stesso id fermano la build.

/** Indirizzo pubblico dell'MP3 di una clip del pacchetto `pacchetto` (nome del file senza .json). Pura. */
export const percorsoMp3 = (pacchetto, id) => `/teoria/audio/${pacchetto}/${id}.mp3`;

/** Unisce i pacchetti [{nome: "intervalli.json", dati}] in {clip: {id: {...note, mp3}}, problemi}. Lo `strumento` del pacchetto
 * (se non e' il pianoforte) passa alle sue clip che non ne dichiarano uno: ogni clip sa con che cosa suonare. Pura. */
export function unisciClip(pacchetti) {
  const clip = {};
  const problemi = [];
  for (const { nome, dati } of pacchetti) {
    const set = nome.replace(/\.json$/, "");
    for (const [id, c] of Object.entries(dati?.clip || {})) {
      if (clip[id]) { problemi.push(`clip ${id}: doppia (${clip[id].mp3.split("/")[3]} e ${set})`); continue; }
      const strumento = c?.strumento || (dati.strumento && dati.strumento !== "pianoforte" ? dati.strumento : undefined);
      clip[id] = { ...c, ...(strumento ? { strumento } : {}), mp3: percorsoMp3(set, id) };
    }
  }
  return { clip, problemi };
}

/** Numeri di capitolo che mancano tra 1 e il piu' alto pubblicato (es. [4, 5]): l'indice lo dice. Pura. */
export function capitoliMancanti(capitoli) {
  const ci = new Set(capitoli.map((c) => c.ordine));
  const max = Math.max(0, ...ci);
  return Array.from({ length: max }, (_, i) => i + 1).filter((n) => !ci.has(n));
}

/** I gruppi di verovio dentro cui una figura puo' avere testo (capp. 19-20): sillabe sotto le note, «cresc.», caselle, Fine/D.C. */
export const CLASSI_CON_TESTO = ["syl", "dir", "ending", "repeatMark"];

/** Le scritte di un SVG di figura: { dentro: [testi nei gruppi ammessi], fuori: numero di <text> fuori posto }. Pura. */
export function testiSvg(testo) {
  const pila = [], dentro = [];
  let fuori = 0, corrente = null;
  for (const m of String(testo || "").matchAll(/<(\/?)([a-zA-Z]+)\b([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { if (corrente !== null) corrente += m[5]; continue; }
    const [, chiude, tag, attr, vuoto] = m;
    if (tag === "g") {
      if (chiude) pila.pop();
      else if (!vuoto) pila.push(((/\bclass="([^"]*)"/.exec(attr) || [])[1] || "").split(/\s+/)[0]);
    } else if (tag === "text" && !chiude && !vuoto) {
      if (pila.some((k) => CLASSI_CON_TESTO.includes(k))) corrente = ""; else fuori++;
    } else if (tag === "text" && chiude && corrente !== null) {
      dentro.push(corrente.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim());
      corrente = null;
    }
  }
  return { dentro: dentro.filter(Boolean), fuori };
}

/** Parole scritte in una figura che il testo alternativo e la didascalia non dicono (chi non vede l'immagine le perderebbe):
 * ogni sillaba (senza trattini e punteggiatura; «co‿e» vale «co» ed «e») deve comparire in alt o didascalia. Pura. */
export function paroleSenzaAlt(figura, scritte) {
  const norma = (s) => String(s || "").toLowerCase().normalize("NFC");
  const testo = norma(`${figura?.alt || ""} ${figura?.didascalia || ""}`);
  const pezzi = scritte.flatMap((s) => norma(s).split(/[‿\s]+/)).map((s) => s.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "")).filter(Boolean);
  return [...new Set(pezzi.filter((s) => !testo.includes(s)))];
}

/** Dimensioni (viewBox) di un SVG di figura, o null se il testo non e' un SVG con viewBox valido, rigo e note. Testo solo
 * nei gruppi ammessi (`CLASSI_CON_TESTO`), niente font da caricare (@font-face: in un <img> non arriva). Pura. */
export function misuraSvg(testo) {
  const m = /<svg\b[^>]*\bviewBox="([\d.\s-]+)"/.exec(testo || "");
  if (!m || !/class="staff"/.test(testo) || !/class="note"/.test(testo) || /<script\b/i.test(testo) || /@font-face/.test(testo)) return null;
  if (testiSvg(testo).fuori) return null;
  const v = m[1].trim().split(/\s+/).map(Number);
  return v.length === 4 && v[2] > 0 && v[3] > 0 ? { larghezza: Math.round(v[2]), altezza: Math.round(v[3]) } : null;
}

/** Indirizzo della pagina di un capitolo (come routeUrl("it", "theory", id)). */
export const urlCapitolo = (id) => `/teoria/${id}/`;

/** Problemi dell'insieme dei capitoli: `ordine` intero e unico, `prerequisiti` che esistono e vengono prima. Pura. */
export function problemiIndice(capitoli) {
  const p = [];
  const perId = new Map(capitoli.map((c) => [c.id, c]));
  const ordini = new Set();
  for (const c of capitoli) {
    if (!Number.isInteger(c.ordine) || c.ordine < 1) p.push(`${c.id}: «ordine» deve essere un numero intero da 1 in su`);
    else if (ordini.has(c.ordine)) p.push(`${c.id}: ordine ${c.ordine} doppio`);
    ordini.add(c.ordine);
    if (c.prerequisiti !== undefined && !Array.isArray(c.prerequisiti)) { p.push(`${c.id}: «prerequisiti» deve essere un elenco di id`); continue; }
    for (const id of c.prerequisiti || []) {
      const pre = perId.get(id);
      if (!pre) p.push(`${c.id}: prerequisito ${id} inesistente`);
      else if (!(pre.ordine < c.ordine)) p.push(`${c.id}: il prerequisito ${id} deve venire prima`);
    }
  }
  return p;
}

/**
 * Capitoli in ordine di `ordine`, ciascuno con `url`, `precedente` / `successivo` ({id, titolo, ordine, url} o null) e
 * `prima` (i prerequisiti risolti, stessa forma). Non modifica gli oggetti ricevuti. Pura.
 */
export function collegaCapitoli(capitoli) {
  const ord = [...capitoli].sort((a, b) => a.ordine - b.ordine);
  const rif = (c) => (c ? { id: c.id, titolo: c.titolo, ordine: c.ordine, url: urlCapitolo(c.id) } : null);
  const perId = new Map(ord.map((c) => [c.id, c]));
  return ord.map((c, i) => ({
    ...c,
    url: urlCapitolo(c.id),
    precedente: rif(ord[i - 1]),
    successivo: rif(ord[i + 1]),
    prima: (c.prerequisiti || []).map((id) => rif(perId.get(id))).filter(Boolean),
  }));
}

/** I nomi scritti a mano sotto la tastiera di una clip (`nomi` nella sezione: es. «Re♭4» invece di «Do♯4», che il pianoforte
 * non distingue) devono essere uno per nota. Pura. */
export function problemiNomiClip(c, clip) {
  const p = [];
  for (const s of c.sezioni || []) {
    for (const cl of s.clip || []) {
      if (cl.nomi === undefined) continue;
      const n = clip[cl.id]?.note?.length;
      if (!Array.isArray(cl.nomi) || !cl.nomi.every((x) => typeof x === "string" && x.length > 0 && x.length <= 8) || (n && cl.nomi.length !== n)) {
        p.push(`${c.id}: sezione ${s.id}: clip ${cl.id}: «nomi» deve avere un nome breve per ogni nota (${n ?? "?"})`);
      }
    }
  }
  return p;
}

/** {capitoli (per `ordine`, collegati), registro [{id, domande: [id...]}], clip: {id: {note, durata_ms, mp3}}}. Lancia con tutti
 * i problemi trovati. `cercaBrano` (vedi problemiRepertorio): di default legge il catalogo in content/, accanto a `dir`. */
export function caricaTeoria(dir, staticDir, cercaBrano = cercaBranoSuDisco(path.resolve(dir, ".."))) {
  const dirClip = path.join(dir, "clip");
  const pacchetti = existsSync(dirClip)
    ? readdirSync(dirClip).filter((n) => n.endsWith(".json")).sort().map((n) => ({ nome: n, dati: JSON.parse(readFileSync(path.join(dirClip, n), "utf8")) }))
    : [];
  const { clip, problemi: doppie } = unisciClip(pacchetti);
  const suDisco = (url) => path.join(staticDir, ...url.split("/").filter(Boolean));
  const nonVuoto = (f) => existsSync(f) && statSync(f).isFile() && statSync(f).size > 0;
  const clipEsiste = (id) => !!clip[id] && nonVuoto(suDisco(clip[id].mp3));
  const noteEsistono = (id) => !!clip[id];
  const misure = new Map(), scritte = new Map();
  const figuraEsiste = (cap, id) => {
    const f = suDisco(percorsoFigura(cap, id));
    const svg = nonVuoto(f) ? readFileSync(f, "utf8") : "";
    const m = svg ? misuraSvg(svg) : null;
    if (m) { misure.set(`${cap}/${id}`, m); scritte.set(`${cap}/${id}`, testiSvg(svg).dentro); }
    return !!m;
  };
  // le parole scritte nelle figure (sillabe, Fine, D.C.) devono arrivare anche a chi non vede l'immagine
  const paroleMute = (c) => c.sezioni.filter((s) => s.figura && scritte.has(`${c.id}/${s.figura.id}`)).flatMap((s) => {
    const mute = paroleSenzaAlt(s.figura, scritte.get(`${c.id}/${s.figura.id}`));
    return mute.length ? [`${c.id}: sezione ${s.id}: figura ${s.figura.id}: alt e didascalia non dicono ${mute.map((x) => `«${x}»`).join(", ")}`] : [];
  });
  const catStrumenti = path.resolve(staticDir, "../assets/strumenti/strumenti.json");
  const strumenti = existsSync(catStrumenti) ? JSON.parse(readFileSync(catStrumenti, "utf8")).strumenti.map((x) => x.id) : null;
  const letti = existsSync(dir)
    ? readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => ({ ...JSON.parse(readFileSync(path.join(dir, n), "utf8")), _file: n }))
    : [];
  // i link interni dei capitoli: un altro capitolo o lo strumento di allenamento
  const pagine = new Set(["/teoria/", "/teoria/strumento/", ...letti.map((c) => urlCapitolo(c.id))]);
  const linkEsiste = (href) => pagine.has(href.endsWith("/") ? href : `${href}/`);
  const problemi = [...pacchetti.flatMap((x) => problemiClip(x.dati, x.nome, strumenti)), ...doppie,
    ...letti.flatMap((c) => [
      ...(c._file === `${c.id}.json` ? [] : [`${c._file}: il nome del file deve essere l'id del capitolo (${c.id}.json)`]),
      ...problemiCapitolo(c, clipEsiste, noteEsistono, cercaBrano, figuraEsiste, linkEsiste), ...problemiNomiClip(c, clip),
      ...(Array.isArray(c.sezioni) ? paroleMute(c) : [])])];
  const ids = letti.map((c) => c.id);
  if (new Set(ids).size !== ids.length) problemi.push("id di capitolo doppi");
  else problemi.push(...problemiIndice(letti));
  if (problemi.length) throw new Error(`content/teoria non valido:\n  ${problemi.join("\n  ")}`);
  const pronti = letti.map(({ _file, ...c }) => ({
    ...c,
    // tutte le clip del capitolo al pianoforte? (la riga «ascolti al pianoforte» sotto il titolo)
    soloPianoforte: [...c.sezioni.flatMap((s) => (s.clip || []).map((k) => k.id)), ...c.domande.flatMap((d) => d.clip || [])].every((id) => !clip[id]?.strumento),
    sezioni: c.sezioni.map((s) => (s.figura ? { ...s, figura: { ...s.figura, src: percorsoFigura(c.id, s.figura.id), ...misure.get(`${c.id}/${s.figura.id}`) } } : s)),
  }));
  const capitoli = collegaCapitoli(pronti);
  return { capitoli, mancanti: capitoliMancanti(capitoli), clip: { schema: 1, clip }, registro: capitoli.map((c) => ({ id: c.id, domande: c.domande.map((d) => d.id) })) };
}
