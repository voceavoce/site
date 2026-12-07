// Capitoli di teoria (content/teoria/*.json): caricamento e VALIDAZIONE a build. Un capitolo sbagliato ferma la
// build: meglio un errore chiaro adesso che un quiz con la risposta giusta fuori dalle opzioni sul sito.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";

const ID = /^[a-z0-9-]{1,40}$/;
const TIPI = new Set(["scelta", "ascolto"]);

/**
 * Problemi del pacchetto delle note delle clip (content/teoria/clip/<set>.json, scritto da `job_teoria_audio --note-json`):
 * [inizio_ms, durata_ms, midi] interi, in ordine, e una durata che chiude dopo l'ultimo inizio. Pura.
 */
export function problemiClip(pacchetto, nome = "clip") {
  const p = [];
  if (!pacchetto || pacchetto.schema !== 1 || typeof pacchetto.clip !== "object" || !pacchetto.clip) return [`${nome}: pacchetto non valido (schema 1)`];
  for (const [id, c] of Object.entries(pacchetto.clip)) {
    const err = (m) => p.push(`${nome}/${id}: ${m}`);
    if (!ID.test(id)) err("id non valido");
    const note = c?.note;
    if (!Array.isArray(note) || !note.length) { err("nessuna nota"); continue; }
    if (note.some((n) => !Array.isArray(n) || n.length < 3 || !n.every(Number.isInteger) || n[0] < 0 || n[1] <= 0 || n[2] < 21 || n[2] > 108)) err("nota non valida ([inizio_ms, durata_ms, midi] interi, midi 21-108)");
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

/** Problemi di un capitolo (vuoto = a posto). `clipEsiste(id)`: l'MP3 c'e'; `noteEsistono(id)`: ci sono le note per gli strumenti;
 * `cercaBrano(slug)`: il brano del riquadro «Nel repertorio» (vedi problemiRepertorio; null = solo la forma). Pura. */
export function problemiCapitolo(c, clipEsiste = () => true, noteEsistono = () => true, cercaBrano = null) {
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
    if (s.link && (!s.link.testo || !/^\/teoria\/[a-z0-9-]*\/?$/.test(s.link.href || ""))) err(`sezione ${s.id}: link non valido (testo e href interno a /teoria/)`);
    for (const cl of s.clip || []) {
      if (!clipEsiste(cl.id)) err(`sezione ${s.id}: clip ${cl.id} inesistente`);
      if (!noteEsistono(cl.id)) err(`sezione ${s.id}: clip ${cl.id} senza note (content/teoria/clip)`);
    }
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
    for (const cl of d.clip || []) {
      if (!clipEsiste(cl)) err(`domanda ${d.id}: clip ${cl} inesistente`);
      if (!noteEsistono(cl)) err(`domanda ${d.id}: clip ${cl} senza note (content/teoria/clip)`);
    }
  }
  for (const liv of [1, 2, 3]) if (!(c.domande || []).some((d) => d.livello === liv)) err(`nessuna domanda di livello ${liv}`);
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

/** Unisce i pacchetti [{nome: "intervalli.json", dati}] in {clip: {id: {...note, mp3}}, problemi}. Pura. */
export function unisciClip(pacchetti) {
  const clip = {};
  const problemi = [];
  for (const { nome, dati } of pacchetti) {
    const set = nome.replace(/\.json$/, "");
    for (const [id, c] of Object.entries(dati?.clip || {})) {
      if (clip[id]) { problemi.push(`clip ${id}: doppia (${clip[id].mp3.split("/")[3]} e ${set})`); continue; }
      clip[id] = { ...c, mp3: percorsoMp3(set, id) };
    }
  }
  return { clip, problemi };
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
  const clipEsiste = (id) => !!clip[id] && existsSync(path.join(staticDir, ...clip[id].mp3.split("/").filter(Boolean)));
  const noteEsistono = (id) => !!clip[id];
  const letti = existsSync(dir)
    ? readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => JSON.parse(readFileSync(path.join(dir, n), "utf8")))
    : [];
  const problemi = [...pacchetti.flatMap((x) => problemiClip(x.dati, x.nome)), ...doppie,
    ...letti.flatMap((c) => [...problemiCapitolo(c, clipEsiste, noteEsistono, cercaBrano), ...problemiNomiClip(c, clip)])];
  const ids = letti.map((c) => c.id);
  if (new Set(ids).size !== ids.length) problemi.push("id di capitolo doppi");
  else problemi.push(...problemiIndice(letti));
  if (problemi.length) throw new Error(`content/teoria non valido:\n  ${problemi.join("\n  ")}`);
  const capitoli = collegaCapitoli(letti);
  return { capitoli, clip: { schema: 1, clip }, registro: capitoli.map((c) => ({ id: c.id, domande: c.domande.map((d) => d.id) })) };
}
