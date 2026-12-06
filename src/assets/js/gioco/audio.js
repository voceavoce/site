// Ascolto delle clip di teoria (T-1184): DUE sorgenti, scelte dall'utente e ricordate in localStorage.
//  - "mp3": file registrati (/teoria/audio/intervalli/<id>.mp3), controlli nativi <audio>;
//  - "strumenti": le stesse note (content/teoria/clip/*.json: [inizio_ms, durata_ms, midi]) suonate dal sintetizzatore
//    del player di studio (study/synth.js + campioni del pianoforte), un pulsante «Ascolta» al posto del <audio>.
// Nessun audio parte da solo: si suona solo al clic. Le parti pure (modo, parti da suonare) sono testate con node:test;
// il resto usa il DOM e Web Audio e si carica solo nel browser (le dipendenze di study/ sono import dinamici).

export const MODI = ["mp3", "strumenti"];
export const MODO_PREDEFINITO = "mp3"; // finche' l'ascolto delle due versioni non e' stato giudicato
const CHIAVE = "vav_gioco_audio_v1";
const BASE_AUDIO = "/teoria/audio/intervalli/";
const LIVELLO = 0.6; // il sintetizzatore del player e' tarato per il mix di un brano: qui da solo copre l'MP3 di ~4 dB e sfiora il fondo scala
const CODA_MS = 350; // dopo l'ultima nota: il tempo del rilascio prima di fermare il sintetizzatore

export const normalizzaModo = (v) => (MODI.includes(v) ? v : MODO_PREDEFINITO);

/** Modo da usare: `?suono=mp3|strumenti` nell'indirizzo (e si ricorda), altrimenti l'ultimo scelto, altrimenti il predefinito. */
export function leggiModo(storage, ricerca = "") {
  const q = new URLSearchParams(ricerca).get("suono");
  if (MODI.includes(q)) { salvaModo(storage, q); return q; }
  try { return normalizzaModo(storage?.getItem(CHIAVE)); } catch { return MODO_PREDEFINITO; }
}
export function salvaModo(storage, modo) {
  try { storage?.setItem(CHIAVE, normalizzaModo(modo)); } catch { /* storage non disponibile: vale per questa visita */ }
}

/** Una clip {note, durata_ms} nella forma che il Synth del player vuole: parti [{chiave, notes}] e durata in secondi. */
export function partiDaClip(clip, chiave = "clip") {
  return { parti: [{ chiave, notes: clip.note }], durata: clip.durata_ms / 1000 };
}
export const fineAttesaMs = (clip) => clip.durata_ms + CODA_MS;

// ---- da qui in poi serve il browser ---------------------------------------------------------------------------------

const stato = { clip: {}, modo: MODO_PREDEFINITO, storage: null };
let contatoreScelte = 0;

function nodo(tag, attr = {}, ...figli) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? "" : v);
  for (const f of figli.flat()) if (f !== null && f !== undefined && f !== false) n.append(f.nodeType ? f : document.createTextNode(String(f)));
  return n;
}
const svuota = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };

/** Da chiamare una volta all'avvio: `clip` = {id: {note, durata_ms}} dal JSON della pagina. */
export function inizializzaAudio({ clip = {}, storage = null, ricerca = "" } = {}) {
  stato.clip = clip;
  stato.storage = storage;
  stato.modo = leggiModo(storage, ricerca);
}
export const modoCorrente = () => stato.modo;
export const hoLeNote = (id) => !!stato.clip[id];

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
    const { parti, durata } = partiDaClip(clip);
    const synth = new this.Synth(this.ctx, this.campioni, { clip: this.master });
    synth.setParti(parti, durata);
    synth.setStrumento("clip", "pianoforte");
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
  }
}
const motore = new Motore();

function audioMp3(id, nome, preload) {
  return nodo("audio", { controls: true, preload, src: `${BASE_AUDIO}${id}.mp3`, "aria-label": nome });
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
      const caricato = !!motore.campioni;
      if (!caricato) msg.textContent = "Carico gli strumenti…";
      await motore.suona(id, riposo);
      msg.textContent = "";
      b.setAttribute("aria-pressed", "true");
      segno.textContent = "■";
      testo.textContent = "Ferma";
      document.dispatchEvent(new CustomEvent("voceavoce:ascolto", { detail: { clip: id, sorgente: "strumenti" } }));
    } catch {
      riposo();
      ripiego("Gli strumenti non si sono caricati: uso il file MP3.");
    }
  });
  motore.precarica().catch(() => {}); // il pianoforte e' gia' pronto quando si preme il pulsante
  return nodo("span", { class: "ascolto" }, b, msg);
}

/**
 * Un ascolto «vivo»: si ridisegna da solo quando l'utente cambia sorgente. `forzaMp3` = ripiego se gli strumenti non vanno
 * (o se per quella clip mancano le note).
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
  const alCambio = () => {
    if (!wrap.isConnected) { document.removeEventListener("vav:suono-cambiato", alCambio); return; }
    disegna();
  };
  document.addEventListener("vav:suono-cambiato", alCambio);
  disegna();
  return wrap;
}

/** Sostituisce gli <audio data-clip> del capitolo (HTML statico) con ascolti vivi; senza JS restano i file MP3. */
export function potenziaClipStatiche(radice = document) {
  radice.querySelectorAll("audio[data-clip]").forEach((a) => {
    a.replaceWith(ascoltoVivo({ id: a.dataset.clip, etichetta: "Ascolta", descrizione: a.getAttribute("aria-label") || "" }));
  });
}

/** Il selettore «Suono degli ascolti» (due scelte): tutte le copie nella pagina restano allineate. */
export function montaSceltaSuono(contenitore) {
  const nome = `suono-${++contatoreScelte}`;
  const radio = (valore, titolo, nota) => {
    const input = nodo("input", { type: "radio", name: nome, value: valore });
    input.checked = stato.modo === valore;
    input.addEventListener("change", () => {
      if (!input.checked) return;
      stato.modo = valore;
      salvaModo(stato.storage, valore);
      motore.ferma();
      document.dispatchEvent(new CustomEvent("vav:suono-cambiato", { detail: { modo: valore } }));
    });
    return nodo("label", { class: "suono__voce" }, input, " ", nodo("strong", {}, titolo), " ", nodo("span", { class: "gioco__nota" }, nota));
  };
  const f = nodo("fieldset", { class: "suono" },
    nodo("legend", {}, "Suono degli ascolti"),
    radio("mp3", "File MP3", "registrazioni pronte, un file per ogni clip"),
    radio("strumenti", "Strumenti del sito", "pianoforte suonato dal browser, come nel player di studio"));
  const sincronizza = () => {
    if (!f.isConnected) { document.removeEventListener("vav:suono-cambiato", sincronizza); return; }
    f.querySelectorAll("input").forEach((i) => { i.checked = i.value === stato.modo; });
  };
  document.addEventListener("vav:suono-cambiato", sincronizza);
  svuota(contenitore).append(f);
}
