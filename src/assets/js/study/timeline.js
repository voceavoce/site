// Funzioni PURE sul tempo (nessun DOM, nessun Web Audio): testate con node:test.
// `sync` e' il contenuto di sync.json: { battute: [{ m, numero, t }], fine }.

/**
 * Indice (nell'elenco `sync.battute`, cioe' in ordine di esecuzione) della battuta che suona al tempo `t`.
 * Ricerca binaria. Prima della prima battuta (lead-in) ritorna -1; dopo l'ultima, l'ultima.
 */
export function measureIndexAt(sync, t) {
  const b = sync.battute;
  if (!b.length || !(t >= b[0].t)) return -1;
  let lo = 0, hi = b.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (b[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Tempo (s) di inizio della battuta di indice `i` (fuori intervallo: viene riportato ai limiti). */
export function timeOfMeasure(sync, i) {
  const b = sync.battute;
  if (!b.length) return 0;
  return b[Math.min(Math.max(0, Math.trunc(i)), b.length - 1)].t;
}

/** Tempo di fine della battuta `i`: inizio della successiva, per l'ultima `sync.fine`. */
export function endOfMeasure(sync, i) {
  const b = sync.battute;
  return i + 1 < b.length ? b[i + 1].t : sync.fine;
}

/**
 * Limiti di un loop dalla battuta `from` alla battuta `to` (indici inclusi, in qualsiasi ordine).
 * Ritorna { from, to, start, end } con gli indici ordinati e limitati, o null se non c'e' nessuna battuta.
 */
export function loopBounds(sync, from, to) {
  const n = sync.battute.length;
  if (!n) return null;
  const clamp = (x) => Math.min(Math.max(0, Math.trunc(Number.isFinite(+x) ? +x : 0)), n - 1);
  const a = clamp(from), b = clamp(to);
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return { from: lo, to: hi, start: timeOfMeasure(sync, lo), end: endOfMeasure(sync, hi) };
}

/**
 * Da dove deve partire «Riproduci»: con un ripeti attivo e la testina fuori dal passaggio (prima dell'inizio o oltre
 * la fine) si parte dall'inizio del passaggio, non dal brano; dentro il passaggio si riprende da dov'e'.
 */
export function startForPlay(range, pos) {
  if (!range || !Number.isFinite(range.start) || !Number.isFinite(range.end) || !(range.end > range.start)) return pos;
  return pos < range.start - 1e-3 || pos >= range.end ? range.start : pos;
}

/**
 * Prima occorrenza (o la piu' vicina a `near`) della battuta di partitura `m` nell'elenco di esecuzione.
 * Serve al tocco sulla partitura: con i ritornelli la stessa `m` compare piu' volte.
 */
export function indexOfScoreMeasure(sync, m, near = 0) {
  let best = -1;
  sync.battute.forEach((x, i) => {
    if (x.m !== m) return;
    if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i;
  });
  return best;
}

/**
 * Prima occorrenza (in ordine di esecuzione) della battuta con il numero STAMPATO in partitura `numero` (sync.battute[].numero,
 * stringa); -1 se non c'e'. Con i ritornelli si prende il primo passaggio.
 */
export function indexOfMeasureNumber(sync, numero) {
  const n = String(numero);
  return sync.battute.findIndex((x) => String(x.numero) === n);
}

/**
 * Punto di partenza chiesto dall'indirizzo del player (link dalle pagine di teoria): `?battuta=32&voce=T`.
 * Ritorna `{ indice, numero, chiave }`: indice nell'elenco di esecuzione (-1 se la battuta manca o non e' valida) e la
 * chiave della traccia della voce (codice "T" o chiave "tenore"; null se non c'e' o e' l'accompagnamento). Pura.
 */
export function partenzaDaIndirizzo(search, sync, tracce = []) {
  const q = new URLSearchParams(search);
  const b = (q.get("battuta") ?? "").trim();
  const indice = /^[1-9]\d{0,4}$/.test(b) ? indexOfMeasureNumber(sync, b) : -1;
  const v = (q.get("voce") ?? "").trim();
  const t = v ? tracce.find((x) => x.tipo !== "accompagnamento" && (x.voce === v || x.chiave === v)) : null;
  return { indice, numero: indice >= 0 ? String(sync.battute[indice].numero) : null, chiave: t?.chiave ?? null };
}

/**
 * Orologio unico. Dato l'ancoraggio (posizione `anchorPos` all'istante `anchorTime` dell'AudioContext), la velocita'
 * `rate` e l'eventuale loop {start,end}, ritorna la posizione in secondi al tempo `now`.
 * Con il loop, se all'ancoraggio la posizione era prima di `end`, quando la testina supera `end` rientra da `start`.
 */
export function computePosition({ anchorPos, anchorTime, now, rate, loop = null, duration = Infinity }) {
  const raw = anchorPos + Math.max(0, now - anchorTime) * rate;
  if (loop && loop.end > loop.start && anchorPos < loop.end && raw >= loop.end) {
    const len = loop.end - loop.start;
    return loop.start + ((raw - loop.start) % len);
  }
  return Math.min(raw, duration);
}

/**
 * Posizione UDIBILE: il tempo del motore indietro di `latency` secondi di orologio (quello che esce adesso dagli
 * altoparlanti e' stato immesso nel bus `latency` fa). Si calcola come computePosition a `now - latency`, quindi
 * rispetta da solo il loop (all'uscita dal loop l'udibile rientra `latency` dopo il motore) e il seek (fermo
 * sul punto finche' il nuovo suono non arriva). Dopo un cambio di velocita' o di loop `prev` e' l'ancoraggio
 * precedente {anchorPos, anchorTime, rate, loop}: serve finche' `now - latency` precede il nuovo ancoraggio.
 * Solo per evidenziazione, posizione mostrata e scroll: seek e confini del loop restano sul tempo del motore.
 */
export function audiblePosition({ anchorPos, anchorTime, now, rate, loop = null, duration = Infinity, latency = 0, prev = null }) {
  const t = now - Math.max(0, latency || 0);
  if (prev && t < anchorTime) return computePosition({ ...prev, now: t, duration });
  return computePosition({ anchorPos, anchorTime, now: t, rate, loop, duration });
}

/** Formatta i secondi come m:ss (arrotondato per difetto). */
export function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Etichette delle battute per i menu: il numero scritto in partitura; se si ripete (ritornelli) aggiunge " (2)". */
export function measureLabels(sync) {
  const seen = new Map();
  return sync.battute.map((b) => {
    const n = (seen.get(b.numero) || 0) + 1;
    seen.set(b.numero, n);
    return n > 1 ? `${b.numero} (${n})` : String(b.numero);
  });
}
