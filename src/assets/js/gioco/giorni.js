// Giorni come interi (dal 2026-01-01, calendario LOCALE del dispositivo): servono alla serie dei giorni e al ripasso.
// Pura: nessun accesso a localStorage ne' a Date.now() se non passato (i test iniettano la data).
export const EPOCA = Date.UTC(2026, 0, 1);

/** Giorno intero della data locale `d` (default: adesso). Il fuso orario non sposta il giorno: si leggono i campi locali. */
export function giornoDa(d = new Date()) {
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCA) / 86400000);
}

/** Data (mezzanotte UTC del calendario) di un giorno intero: solo per mostrarla ("tra 3 giorni"). */
export function dataDaGiorno(g) {
  return new Date(EPOCA + g * 86400000);
}

/** «oggi», «domani», «tra N giorni», «ieri», «N giorni fa». */
export function descriviScadenza(scade, oggi) {
  const d = scade - oggi;
  if (d === 0) return "oggi";
  if (d === 1) return "domani";
  if (d === -1) return "ieri";
  return d > 0 ? `tra ${d} giorni` : `${-d} giorni fa`;
}

/**
 * Serie dei giorni «gentile»: continua anche con UN giorno di riposo (distanza <= 2); dopo una pausa piu' lunga
 * riparte da 1 SENZA messaggi di perdita. Non diminuisce mai i giorni totali. Ritorna un nuovo oggetto.
 */
export function registraGiorno(giorni, oggi) {
  const g = { ultimo: null, totali: 0, serie: 0, ...giorni };
  if (g.ultimo === oggi) return g;
  const distanza = g.ultimo === null ? Infinity : oggi - g.ultimo;
  if (distanza < 0) return g; // orologio indietro: non si tocca nulla
  return {
    ultimo: oggi,
    totali: Math.min(255, g.totali + 1),
    serie: distanza <= 2 ? Math.min(255, g.serie + 1) : 1,
  };
}
