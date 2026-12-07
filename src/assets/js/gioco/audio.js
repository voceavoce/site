// Ascolto delle clip di teoria. Sorgente normale: le note (content/teoria/clip/*.json: [inizio_ms, durata_ms, midi]) suonate dal
// sintetizzatore del player di studio con i campioni del pianoforte (decisione dell'utente, T-1184: MIDI e MP3 suonano uguale).
// L'MP3 (/teoria/audio/<pacchetto>/<id>.mp3, campo `mp3` della clip; controlli nativi <audio>) resta SOLO come ripiego: se i campioni non si caricano o per
// quella clip mancano le note; `?suono=mp3` nell'indirizzo lo forza (per provarlo). Nessun audio parte da solo: solo al clic.
// Mentre una clip suona accende i tasti della tastiera della lezione (figure.tastiera[data-clip]).
// Le parti pure sono testate con node:test; il resto usa DOM e Web Audio (le dipendenze di study/ sono import dinamici).

export const MODI = ["strumenti", "mp3"];
export const MODO_PREDEFINITO = "strumenti";
const LIVELLO = 0.6; // il sintetizzatore del player e' tarato per il mix di un brano: da solo coprirebbe l'MP3 di ~4 dB
const CODA_MS = 350; // dopo l'ultima nota: il tempo del rilascio prima di fermare il sintetizzatore

/** Sorgente da usare: strumenti, salvo `?suono=mp3` (prova del ripiego). Pura. */
export function leggiModo(ricerca = "") {
  return new URLSearchParams(ricerca).get("suono") === "mp3" ? "mp3" : MODO_PREDEFINITO;
}

/** Lo strumento del sito con cui suona una clip: il suo `strumento` (capitolo 1: flauto, archi, voce, organo) o il pianoforte. Pura. */
export const strumentoDi = (clip) => (typeof clip?.strumento === "string" && clip.strumento) || "pianoforte";

/** Una clip {note, durata_ms} nella forma che il Synth del player vuole: parti [{chiave, notes}] e durata in secondi. */
export function partiDaClip(clip, chiave = "clip") {
  return { parti: [{ chiave, notes: clip.note }], durata: clip.durata_ms / 1000 };
}
export const fineAttesaMs = (clip) => clip.durata_ms + CODA_MS;
/** Indirizzo dell'MP3 di ripiego: sta nella clip (`mp3`, ricavato a build dal pacchetto del capitolo). Pura. */
export const mp3Di = (clip, id) => clip?.[id]?.mp3 || "";

/** Quando accendere e spegnere ogni tasto: [{midi, onMs, offMs}] dall'inizio della clip. Pura. */
export function eventiTastiera(note) {
  return note.map(([inizio, durata, midi]) => ({ midi, onMs: inizio, offMs: inizio + durata }));
}

// ---- da qui in poi serve il browser ---------------------------------------------------------------------------------

const stato = { clip: {}, modo: MODO_PREDEFINITO };

function nodo(tag, attr = {}, ...figli) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? "" : v);
  for (const f of figli.flat()) if (f !== null && f !== undefined && f !== false) n.append(f.nodeType ? f : document.createTextNode(String(f)));
  return n;
}
const svuota = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };

/** Da chiamare una volta all'avvio: `clip` = {id: {note, durata_ms}} dal JSON della pagina. */
export function inizializzaAudio({ clip = {}, ricerca = "" } = {}) {
  stato.clip = clip;
  stato.modo = leggiModo(ricerca);
}
export const hoLeNote = (id) => !!stato.clip[id];

// --- i tasti della tastiera si accendono con le note ------------------------------------------------------------
let timerTasti = [];
function spegniTasti() {
  for (const t of timerTasti) clearTimeout(t);
  timerTasti = [];
  if (typeof document !== "undefined") document.querySelectorAll(".tasto--suona").forEach((n) => n.classList.remove("tasto--suona"));
}
// La stessa clip puo' comparire in piu' sezioni (e nel quiz): si accende SOLO la tastiera dello stesso elemento (<li>) del pulsante
// premuto. Niente ripiego sulla prima tastiera con quell'id: sarebbe quella di un'altra sezione e, nel quiz, svelerebbe la risposta.
function accendiTasti(id, origine) {
  spegniTasti();
  const clip = stato.clip[id];
  const fig = origine?.closest?.("li")?.querySelector(`figure.tastiera[data-clip="${CSS.escape(id)}"]`);
  if (!clip || !fig) return;
  const cambia = (midi, su) => fig.querySelectorAll(`[data-midi="${midi}"]`).forEach((n) => n.classList.toggle("tasto--suona", su));
  for (const e of eventiTastiera(clip.note)) {
    timerTasti.push(setTimeout(() => cambia(e.midi, true), e.onMs));
    timerTasti.push(setTimeout(() => cambia(e.midi, false), e.offMs));
  }
}
if (typeof document !== "undefined") {
  document.addEventListener("voceavoce:ascolto", (e) => accendiTasti(e.detail?.clip, e.target));
  document.addEventListener("voceavoce:ascolto-fine", spegniTasti);
}

class Motore {
  constructor() { this.ctx = null; this.pronto = null; this.synth = null; this.timer = 0; this.alFine = null; }
  /** SINCRONO, nel gestore del clic: i browser sbloccano l'audio solo se il contesto nasce dal gesto dell'utente. */
  sblocca() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = LIVELLO;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }
  /** Catalogo e campioni del pianoforte (una volta sola; i file stanno in /assets/strumenti, in cache col player). */
  precarica() {
    if (!this.pronto) {
      this.pronto = (async () => {
        const [{ caricaCatalogo, Campioni }, { Synth }] = await Promise.all([import("../study/strumenti.js"), import("../study/synth.js")]);
        const campioni = new Campioni(await caricaCatalogo());
        await campioni.carica("pianoforte");
        this.Synth = Synth;
        this.campioni = campioni;
      })().catch((e) => { this.pronto = null; throw e; });
    }
    return this.pronto;
  }
  async suona(id, alFine) {
    await this.precarica();
    this.ferma();
    const clip = stato.clip[id];
    if (!clip) throw new Error(`clip senza note: ${id}`);
    const strumento = strumentoDi(clip);
    await this.campioni.carica(strumento); // il pianoforte e' gia' caricato; gli altri strumenti al primo ascolto
    const { parti, durata } = partiDaClip(clip);
    const synth = new this.Synth(this.ctx, this.campioni, { clip: this.master });
    synth.setParti(parti, durata);
    synth.setStrumento("clip", strumento);
    synth.setTracce(new Set(["clip"]));
    synth.start(0, this.ctx.currentTime + 0.05, 1, null);
    this.synth = synth;
    this.alFine = alFine;
    this.timer = setTimeout(() => this.ferma(), fineAttesaMs(clip));
  }
  ferma() {
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
    if (this.synth) { this.synth.stop(); this.synth = null; }
    const f = this.alFine;
    this.alFine = null;
    if (f) f();
    document.dispatchEvent(new CustomEvent("voceavoce:ascolto-fine"));
  }
}
const motore = new Motore();

function audioMp3(id, nome, preload) {
  return nodo("audio", { controls: true, preload, src: mp3Di(stato.clip, id), "aria-label": nome });
}

// `etichetta` = testo del pulsante (cio' che si vede); `descrizione` = di cosa si tratta, solo per chi usa lo screen reader
function pulsanteStrumenti(id, etichetta, descrizione, ripiego) {
  const segno = nodo("span", { "aria-hidden": "true" }, "▶");
  const testo = nodo("span", {}, etichetta);
  const b = nodo("button", { type: "button", class: "btn btn--ghost ascolto__btn", "aria-pressed": "false" }, segno, " ", testo,
    descrizione ? nodo("span", { class: "sr-only" }, `: ${descrizione}`) : null);
  const msg = nodo("span", { class: "ascolto__stato", role: "status", "aria-live": "polite" });
  const riposo = () => { b.setAttribute("aria-pressed", "false"); segno.textContent = "▶"; testo.textContent = etichetta; };
  b.addEventListener("click", async () => {
    if (b.getAttribute("aria-pressed") === "true") { motore.ferma(); return; }
    motore.sblocca();
    msg.textContent = "";
    try {
      if (!motore.campioni) msg.textContent = "Carico gli strumenti…";
      await motore.suona(id, riposo);
      msg.textContent = "";
      b.setAttribute("aria-pressed", "true");
      segno.textContent = "■";
      testo.textContent = "Ferma";
      b.dispatchEvent(new CustomEvent("voceavoce:ascolto", { bubbles: true, detail: { clip: id, sorgente: "strumenti" } })); // risale fino a document
    } catch {
      riposo();
      ripiego("Gli strumenti non si sono caricati: uso il file MP3.");
    }
  });
  motore.precarica().catch(() => {}); // il pianoforte e' gia' pronto quando si preme il pulsante
  return nodo("span", { class: "ascolto" }, b, msg);
}

/**
 * Un ascolto: pulsante «Ascolta» con gli strumenti oppure, di ripiego, il lettore dell'MP3. Se gli strumenti non si caricano
 * il pulsante si trasforma da solo nel lettore MP3, con un avviso.
 */
export function ascoltoVivo({ id, etichetta, descrizione = "", preload = "none" }) {
  const wrap = nodo("span", { class: "ascolto-wrap", "data-clip": id });
  const disegna = (avviso) => {
    svuota(wrap);
    if (stato.modo === "strumenti" && hoLeNote(id) && !avviso) {
      wrap.append(pulsanteStrumenti(id, etichetta, descrizione, (m) => disegna(m)));
    } else {
      wrap.append(audioMp3(id, descrizione || etichetta, preload));
      if (avviso) wrap.append(nodo("span", { class: "ascolto__stato", role: "status" }, avviso));
    }
  };
  disegna();
  return wrap;
}

/** Sostituisce gli <audio data-clip> del capitolo (HTML statico) con ascolti vivi; senza JS restano i file MP3. */
export function potenziaClipStatiche(radice = document) {
  radice.querySelectorAll("audio[data-clip]").forEach((a) => {
    a.replaceWith(ascoltoVivo({ id: a.dataset.clip, etichetta: "Ascolta", descrizione: a.getAttribute("aria-label") || "" }));
  });
}
