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

/** Problemi di un capitolo (vuoto = a posto). `clipEsiste(id)`: l'MP3 c'e'; `noteEsistono(id)`: ci sono le note per gli strumenti. Pura. */
export function problemiCapitolo(c, clipEsiste = () => true, noteEsistono = () => true) {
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

/** {capitoli (per `ordine`), registro [{id, domande: [id...]}], clip: {id: {note, durata_ms}}}. Lancia con tutti i problemi trovati. */
export function caricaTeoria(dir, staticDir) {
  const clipEsiste = (id) => existsSync(path.join(staticDir, "teoria", "audio", "intervalli", `${id}.mp3`));
  const dirClip = path.join(dir, "clip");
  const pacchetti = existsSync(dirClip)
    ? readdirSync(dirClip).filter((n) => n.endsWith(".json")).sort().map((n) => ({ nome: n, dati: JSON.parse(readFileSync(path.join(dirClip, n), "utf8")) }))
    : [];
  const clip = Object.assign({}, ...pacchetti.map((x) => x.dati.clip || {}));
  const noteEsistono = (id) => !!clip[id];
  const capitoli = existsSync(dir)
    ? readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => JSON.parse(readFileSync(path.join(dir, n), "utf8")))
    : [];
  const problemi = [...pacchetti.flatMap((x) => problemiClip(x.dati, x.nome)), ...capitoli.flatMap((c) => problemiCapitolo(c, clipEsiste, noteEsistono))];
  const ids = capitoli.map((c) => c.id);
  if (new Set(ids).size !== ids.length) problemi.push("id di capitolo doppi");
  if (problemi.length) throw new Error(`content/teoria non valido:\n  ${problemi.join("\n  ")}`);
  capitoli.sort((a, b) => a.ordine - b.ordine);
  return { capitoli, clip: { schema: 1, clip }, registro: capitoli.map((c) => ({ id: c.id, domande: c.domande.map((d) => d.id) })) };
}
