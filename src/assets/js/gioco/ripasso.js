// Ripasso a intervalli: una domanda sbagliata torna dopo 1, poi 3, poi 7 giorni. Non e' una punizione: se la si
// azzecca al ripasso si avanza e, dopo l'ultimo passo, esce dall'elenco. Pura: lavora su un oggetto capitolo.
export const PASSI = [1, 3, 7];

const senza = (ripasso, q) => ripasso.filter((r) => r.q !== q);

/** Errore (in quiz o in ripasso): la domanda ripartisce dal primo passo. */
export function sbagliata(cap, q, oggi) {
  return { ...cap, ripasso: [...senza(cap.ripasso, q), { q, passo: 0, scade: oggi + PASSI[0] }] };
}

/** Risposta giusta AL RIPASSO: avanza di un passo; dopo l'ultimo la domanda esce. Se non e' in elenco non fa nulla. */
export function risolta(cap, q, oggi) {
  const r = cap.ripasso.find((x) => x.q === q);
  if (!r) return cap;
  const passo = r.passo + 1;
  if (passo >= PASSI.length) return { ...cap, ripasso: senza(cap.ripasso, q) };
  return { ...cap, ripasso: [...senza(cap.ripasso, q), { q, passo, scade: oggi + PASSI[passo] }] };
}

/** Id delle domande da ripassare oggi (scadenza <= oggi), le piu' vecchie per prime. */
export function dovute(cap, oggi) {
  return cap.ripasso.filter((r) => r.scade <= oggi).sort((a, b) => a.scade - b.scade || a.q.localeCompare(b.q)).map((r) => r.q);
}

/** Giorno della prossima scadenza futura, o null. */
export function prossima(cap, oggi) {
  const f = cap.ripasso.map((r) => r.scade).filter((s) => s > oggi);
  return f.length ? Math.min(...f) : null;
}
