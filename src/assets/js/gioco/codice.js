// CODICE DI RECUPERO: i progressi in poche decine di caratteri da copiare sul diario, per riprenderli su un altro
// dispositivo o darli all'insegnante. Binario compatto + CRC16, in base 32 senza lettere ambigue, a gruppi di 4.
// Niente cifratura ne' segreti: sono solo stelle e medaglie. Il formato e' un contratto (VERSIONE 1): si estende
// con una versione nuova, mai cambiando questa.
import { MEDAGLIE } from "./medaglie.js";
import { sanifica, statoVuoto } from "./archivio.js";

export const VERSIONE_CODICE = 1;
const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford: niente I, L, O, U
const NULLO = 0xffff;

export class ErroreCodice extends Error {
  constructor(motivo) { super(motivo); this.motivo = motivo; }
}

export function crc16(byte) {
  let c = 0xffff;
  for (const b of byte) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

export function inBase32(byte) {
  let bit = 0, acc = 0, out = "";
  for (const b of byte) {
    acc = (acc << 8) | b; bit += 8;
    while (bit >= 5) { out += ALFABETO[(acc >> (bit - 5)) & 31]; bit -= 5; }
    acc &= (1 << bit) - 1;
  }
  if (bit) out += ALFABETO[(acc << (5 - bit)) & 31];
  return out;
}

export function daBase32(testo) {
  const pulito = testo.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  const byte = [];
  let bit = 0, acc = 0;
  for (const ch of pulito) {
    const v = ALFABETO.indexOf(ch);
    if (v < 0) throw new ErroreCodice("carattere");
    acc = (acc << 5) | v; bit += 5;
    if (bit >= 8) { byte.push((acc >> (bit - 8)) & 255); bit -= 8; }
    acc &= (1 << bit) - 1;
  }
  return Uint8Array.from(byte);
}

const gruppi = (s) => s.match(/.{1,4}/g).join("-");

/**
 * @param registro [{id, domande: [id...]}] nell'ORDINE del sito (append-only): indice di capitolo e di domanda
 *                 sono la loro posizione qui.
 */
export function codiceDa(stato, registro) {
  const b = [VERSIONE_CODICE];
  const u16 = (n) => b.push((n >> 8) & 255, n & 255);
  let maschera = 0;
  MEDAGLIE.forEach((m, i) => { if (stato.medaglie.includes(m.id)) maschera |= 1 << i; });
  u16(maschera);
  u16(stato.giorni.ultimo === null ? NULLO : stato.giorni.ultimo);
  b.push(stato.giorni.totali, stato.giorni.serie, stato.contatori.ascoltoMigliore, stato.contatori.ripassiFatti);
  const presenti = registro.map((r, i) => [r, i]).filter(([r]) => stato.capitoli[r.id]);
  b.push(presenti.length);
  for (const [r, i] of presenti) {
    const c = stato.capitoli[r.id];
    const rip = c.ripasso.map((x) => [r.domande.indexOf(x.q), x]).filter(([k]) => k >= 0);
    b.push(i, c.stelle, c.tentativi, c.migliore, rip.length);
    for (const [k, x] of rip) { b.push(k, x.passo); u16(x.scade); }
  }
  const c = crc16(b);
  b.push((c >> 8) & 255, c & 255);
  return gruppi(inBase32(Uint8Array.from(b)));
}

export function statoDaCodice(codice, registro) {
  const b = daBase32(String(codice));
  if (b.length < 12) throw new ErroreCodice("corto");
  const dati = b, corpoLen = dati.length - 2; // minimo 12 byte: versione, 2+2+4+1 di corpo, CRC16
  if (crc16(dati.subarray(0, corpoLen)) !== ((dati[corpoLen] << 8) | dati[corpoLen + 1])) throw new ErroreCodice("controllo");
  let p = 0;
  const u8 = () => { if (p >= corpoLen) throw new ErroreCodice("troncato"); return dati[p++]; };
  const u16 = () => (u8() << 8) | u8();
  if (u8() !== VERSIONE_CODICE) throw new ErroreCodice("versione");
  const s = statoVuoto();
  const maschera = u16();
  s.medaglie = MEDAGLIE.filter((_, i) => maschera & (1 << i)).map((m) => m.id);
  const ultimo = u16();
  s.giorni = { ultimo: ultimo === NULLO ? null : ultimo, totali: u8(), serie: u8() };
  s.contatori = { ascoltoMigliore: u8(), ripassiFatti: u8() };
  const n = u8();
  for (let k = 0; k < n; k++) {
    const r = registro[u8()];
    const cap = { stelle: u8(), tentativi: u8(), migliore: u8(), ripasso: [] };
    const nr = u8();
    for (let j = 0; j < nr; j++) {
      const q = r?.domande[u8()], passo = u8(), scade = u16();
      if (q) cap.ripasso.push({ q, passo, scade });
    }
    if (r) s.capitoli[r.id] = cap;
  }
  return sanifica(s);
}
