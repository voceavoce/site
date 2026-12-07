// Audio dello strumento di allenamento: voci dal vivo con i campioni del player di studio (/assets/strumenti) e metronomo.
// Nessun audio parte da solo: il contesto nasce nel gesto dell'utente (`sblocca`, sincrono) e i campioni si caricano prima.
import { campioneVicino, guadagnoVelocita, durataMassimaCampione } from "../study/schedule.js";
import { caricaCatalogo, Campioni } from "../study/strumenti.js";
import { eAccento } from "./strumento-lib.js";

const LEVEL = 1.5;        // come il Synth del player: i campioni sono equalizzati a RMS 0,07
const MASTER = 1.0;       // il catalogo abbassa il pianoforte (guadagno 0,5): qui si recupera, cosi' la tastiera suona come prima e l'organo ne uguaglia il livello; il compressore tiene gli accordi
const FADE_IN = 0.004;
const REL_PIANO = 0.3;    // il «smorzatore» quando si lascia il tasto
const REL_TENUTO = 0.09;
const ANTICIPO = 0.12;    // s di anticipo del metronomo sul clock audio
const TICK_MS = 25;

export class Audio {
  constructor() { this.ctx = null; this.campioni = null; this.pronto = null; this.voci = new Map(); }

  /** SINCRONO, nel gestore del gesto: i browser sbloccano l'audio solo se il contesto nasce li'. */
  sblocca() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor(); // niente saturazione con 6-8 note insieme
      this.master = this.ctx.createGain();
      this.master.gain.value = MASTER;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }

  /** Catalogo e campioni di uno strumento (una volta sola). */
  async carica(id) {
    if (!this.campioni) this.campioni = new Campioni(await caricaCatalogo());
    return this.campioni.carica(id);
  }
  precarica() {
    if (!this.pronto) this.pronto = this.carica("pianoforte").catch((e) => { this.pronto = null; throw e; });
    return this.pronto;
  }
  pianoPronto() { return !!this.campioni?.get("pianoforte"); }

  /**
   * Inizia una nota che dura finche' non si chiama `ferma(midi)`. `strumento`: «pianoforte» (decade da solo) o «organo»
   * (ciclico: la nota lunga). Ritorna false se i campioni non ci sono ancora.
   */
  suona(midi, strumento = "pianoforte") {
    const camp = this.campioni?.get(strumento);
    if (!camp || !this.ctx) return false;
    this.ferma(midi, true);
    const { def, buffer } = camp;
    const { indice, rate } = campioneVicino(def, midi);
    const ctx = this.ctx, t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const base = indice * def.slot;
    if (def.loop) { src.loop = true; src.loopStart = base + def.loop[indice][0]; src.loopEnd = base + def.loop[indice][1]; }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(LEVEL * (def.guadagno || 1) * guadagnoVelocita(80), t0 + FADE_IN);
    src.connect(g);
    g.connect(this.master);
    src.start(t0, base + def.pad);
    // un campione non ciclico non puo' suonare oltre il suo slot (si sentirebbe la nota dopo): si chiude comunque in tempo
    if (!def.loop) src.stop(t0 + durataMassimaCampione(def, rate));
    const voce = { src, g, rel: def.loop ? REL_TENUTO : REL_PIANO };
    src.onended = () => { if (this.voci.get(midi) === voce) this.voci.delete(midi); try { g.disconnect(); } catch { /* gia' scollegato */ } };
    this.voci.set(midi, voce);
    return true;
  }

  /** Lascia il tasto: la nota si spegne con un breve rilascio. `subito`: per rifare la stessa nota. */
  ferma(midi, subito = false) {
    const v = this.voci.get(midi);
    if (!v || !this.ctx) return;
    this.voci.delete(midi);
    const now = this.ctx.currentTime, rel = subito ? 0.02 : v.rel;
    try {
      v.g.gain.cancelScheduledValues(now);
      v.g.gain.setTargetAtTime(0, now, rel / 4);
      v.src.stop(now + rel + 0.05);
    } catch { /* gia' fermata */ }
  }
  fermaTutto() { for (const m of [...this.voci.keys()]) this.ferma(m); }
}

/** Metronomo: scheduler con anticipo sul clock di Web Audio (mai setTimeout per il suono). `alBattito(indice, quando)` per la parte visiva. */
export class Metronomo {
  constructor(audio, alBattito) { this.audio = audio; this.alBattito = alBattito; this.timer = 0; this.n = 0; this.bpm = 80; this.battiti = 4; this.prossimo = 0; }
  get attivo() { return this.timer !== 0; }
  avvia(bpm, battiti) {
    this.ferma();
    this.audio.sblocca();
    this.bpm = bpm; this.battiti = battiti; this.n = 0;
    this.prossimo = this.audio.ctx.currentTime + 0.06;
    this.#tick();
    this.timer = setInterval(() => this.#tick(), TICK_MS);
  }
  imposta(bpm, battiti) {
    this.bpm = bpm;
    if (battiti !== this.battiti) { this.battiti = battiti; this.n = 0; }
  }
  ferma() { if (this.timer) { clearInterval(this.timer); this.timer = 0; } }
  #tick() {
    const ctx = this.audio.ctx;
    while (this.prossimo < ctx.currentTime + ANTICIPO) {
      const indice = this.n % this.battiti;
      this.#click(this.prossimo, eAccento(indice, this.battiti));
      const quando = this.prossimo;
      setTimeout(() => this.alBattito?.(indice), Math.max(0, (quando - ctx.currentTime) * 1000));
      this.prossimo += 60 / this.bpm;
      this.n++;
    }
  }
  #click(t, accento) {
    const ctx = this.audio.ctx;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = accento ? 1760 : 1175;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accento ? 0.9 : 0.55, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(g);
    g.connect(ctx.destination); // diretto: il metronomo non passa dal compressore dei tasti, cosi' non si abbassa suonando
    osc.start(t);
    osc.stop(t + 0.06);
  }
}
