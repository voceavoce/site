// Archivio dei progressi: UN oggetto JSON in localStorage, versionato, che non lascia mai il dispositivo.
// Se localStorage non c'e' (navigazione privata, blocchi della scuola) si lavora in memoria e lo si DICE.
import { MEDAGLIE } from "./medaglie.js";

export const CHIAVE = "vav_gioco_v1";
export const VERSIONE = 1;

export const capitoloVuoto = () => ({ stelle: 0, tentativi: 0, migliore: 0, ripasso: [] });

export function statoVuoto() {
  return {
    v: VERSIONE,
    medaglie: [],
    giorni: { ultimo: null, totali: 0, serie: 0 },
    contatori: { ascoltoMigliore: 0, ripassiFatti: 0 },
    capitoli: {},
  };
}

const int = (x, min, max, def = min) => (Number.isFinite(x) ? Math.min(max, Math.max(min, Math.trunc(x))) : def);

/** Rende SICURO uno stato letto dal disco o da un codice: tipi, limiti, id sconosciuti scartati. Mai un'eccezione. */
export function sanifica(grezzo) {
  const s = statoVuoto();
  if (!grezzo || typeof grezzo !== "object") return s;
  const noti = new Set(MEDAGLIE.map((m) => m.id));
  s.medaglie = [...new Set((Array.isArray(grezzo.medaglie) ? grezzo.medaglie : []).filter((m) => noti.has(m)))];
  const g = grezzo.giorni || {};
  s.giorni = { ultimo: g.ultimo === null || g.ultimo === undefined ? null : int(g.ultimo, 0, 65534), totali: int(g.totali, 0, 255), serie: int(g.serie, 0, 255) };
  const c = grezzo.contatori || {};
  s.contatori = { ascoltoMigliore: int(c.ascoltoMigliore, 0, 255), ripassiFatti: int(c.ripassiFatti, 0, 255) };
  for (const [id, cap] of Object.entries(grezzo.capitoli && typeof grezzo.capitoli === "object" ? grezzo.capitoli : {})) {
    if (!/^[a-z0-9-]{1,40}$/.test(id) || !cap || typeof cap !== "object") continue;
    s.capitoli[id] = {
      stelle: int(cap.stelle, 0, 3), tentativi: int(cap.tentativi, 0, 255), migliore: int(cap.migliore, 0, 100),
      ripasso: (Array.isArray(cap.ripasso) ? cap.ripasso : [])
        .filter((r) => r && typeof r.q === "string" && /^[a-z0-9-]{1,40}$/.test(r.q))
        .map((r) => ({ q: r.q, passo: int(r.passo, 0, 2), scade: int(r.scade, 0, 65534) })),
    };
  }
  return s;
}

/** Archivio su un «storage» qualsiasi (localStorage, o un oggetto con getItem/setItem nei test). */
export function creaArchivio(storage) {
  let memoria = null;
  let persistente = !!storage;
  return {
    get persistente() { return persistente; },
    carica() {
      if (memoria) return memoria;
      let stato = statoVuoto();
      try {
        const testo = storage?.getItem(CHIAVE);
        if (testo) stato = sanifica(JSON.parse(testo));
      } catch { persistente = false; }
      memoria = stato;
      return stato;
    },
    salva(stato) {
      memoria = stato;
      try { storage?.setItem(CHIAVE, JSON.stringify(stato)); } catch { persistente = false; }
      return stato;
    },
    azzera() {
      memoria = statoVuoto();
      try { storage?.removeItem?.(CHIAVE); } catch { /* niente */ }
      return memoria;
    },
  };
}

/** localStorage se usabile, altrimenti null (la lettura stessa puo' lanciare). */
export function storageDelBrowser(finestra = globalThis) {
  try {
    const s = finestra.localStorage;
    s.setItem("vav_prova", "1");
    s.removeItem("vav_prova");
    return s;
  } catch { return null; }
}
