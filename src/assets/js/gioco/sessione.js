// Una sessione di quiz: scelta delle domande con difficolta' ADATTIVA, ordine delle risposte rimescolato, punteggio.
// Nessun tempo limite (WCAG 2.2.1) e nessun accesso al DOM: la pagina chiede `prossima()` e comunica `rispondi()`.

/** Generatore pseudo-casuale con seme (per i test e per sessioni riproducibili). */
export function mulberry32(seme) {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stelle dal percento di risposte giuste: 100 -> 3, >= 80 -> 2, >= 60 -> 1, altrimenti 0. */
export function stelleDa(percento) {
  return percento >= 100 ? 3 : percento >= 80 ? 2 : percento >= 60 ? 1 : 0;
}

function rimescola(n, rng, fisse) {
  const o = Array.from({ length: n }, (_, i) => i);
  if (fisse) return o;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
}

export class Sessione {
  /**
   * @param domande [{id, tipo, livello 1-3, testo, opzioni[], giusta, spiegazione, fisse?}]
   * @param opzioni {n: quante domande (default 8), rng, ids: se dato, SOLO queste domande nell'ordine dato (ripasso)}
   */
  constructor(domande, { n = 8, rng = Math.random, ids = null } = {}) {
    this.rng = rng;
    this.perId = new Map(domande.map((d) => [d.id, d]));
    this.ripasso = Array.isArray(ids);
    this.coda = this.ripasso ? ids.filter((i) => this.perId.has(i)) : null;
    this.totale = this.ripasso ? this.coda.length : Math.min(n, domande.length);
    this.pool = domande;
    this.usate = new Set();
    this.livello = 1;
    this.giusteDiFila = 0;
    this.sbagliateDiFila = 0;
    this.risposte = [];
    this.corrente = null;
  }

  get finita() { return this.risposte.length >= this.totale && !this.corrente; }
  get numero() { return this.risposte.length + (this.corrente ? 1 : 0); }

  _scegli() {
    if (this.ripasso) return this.perId.get(this.coda[this.risposte.length]);
    const libere = this.pool.filter((d) => !this.usate.has(d.id));
    if (!libere.length) return null;
    // livello di destinazione; se vuoto il piu' vicino (a parita' il piu' facile)
    const distanza = (d) => Math.abs(d.livello - this.livello) * 10 + d.livello;
    const best = Math.min(...libere.map(distanza));
    const candidate = libere.filter((d) => distanza(d) === best);
    return candidate[Math.floor(this.rng() * candidate.length)];
  }

  /** La domanda successiva: {domanda, ordine} (ordine = indici delle opzioni nell'ordine mostrato) o null se finita. */
  prossima() {
    if (this.corrente) return this.corrente;
    if (this.risposte.length >= this.totale) return null;
    const d = this._scegli();
    if (!d) return null;
    this.usate.add(d.id);
    this.corrente = { domanda: d, ordine: rimescola(d.opzioni.length, this.rng, d.fisse) };
    return this.corrente;
  }

  /** `posizione` = indice dell'opzione NELL'ORDINE MOSTRATO. Ritorna {giusta, posizioneGiusta, spiegazione}. */
  rispondi(posizione) {
    const c = this.corrente;
    if (!c) throw new Error("nessuna domanda in corso");
    const scelta = c.ordine[posizione];
    if (scelta === undefined) throw new Error("risposta fuori dalle opzioni");
    const giusta = scelta === c.domanda.giusta;
    this.risposte.push({ q: c.domanda.id, tipo: c.domanda.tipo, livello: c.domanda.livello, giusta });
    if (giusta) { this.giusteDiFila++; this.sbagliateDiFila = 0; } else { this.sbagliateDiFila++; this.giusteDiFila = 0; }
    if (!this.ripasso) { // adattiva: 3 giuste di fila -> piu' difficile; 2 errori di fila -> piu' facile
      if (this.giusteDiFila >= 3) { this.livello = Math.min(3, this.livello + 1); this.giusteDiFila = 0; }
      if (this.sbagliateDiFila >= 2) { this.livello = Math.max(1, this.livello - 1); this.sbagliateDiFila = 0; }
    }
    const out = { giusta, posizioneGiusta: c.ordine.indexOf(c.domanda.giusta), spiegazione: c.domanda.spiegazione };
    this.corrente = null;
    return out;
  }

  get risultato() {
    const giuste = this.risposte.filter((r) => r.giusta).length;
    const totale = this.risposte.length;
    const percento = totale ? Math.round((giuste / totale) * 100) : 0;
    return { giuste, totale, percento, stelle: stelleDa(percento), errate: this.risposte.filter((r) => !r.giusta).map((r) => r.q), risposte: this.risposte };
  }
}
