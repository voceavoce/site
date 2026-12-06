// Strumento di allenamento (/teoria/strumento/): la parte PURA, senza DOM né Web Audio, provata con node:test.
// Stato, limiti delle ottave, tasti del computer, nomi delle note e degli intervalli, metronomo (tempo, andamento, «batti il tempo»),
// indirizzo della pagina. Niente si salva nel browser: le scelte vivono solo nell'indirizzo (condivisibile).

export const DA_VALIDI = [36, 48, 60];      // Do2, Do3, Do4
export const MIDI_MAX = 96;                  // Do7: i campioni del pianoforte arrivano a 102
export const BPM_MIN = 30;
export const BPM_MAX = 200;
export const BATTITI = [2, 3, 4];
export const MODI_NOMI = ["no", "it", "en"];

export const STATO_INIZIALE = Object.freeze({ da: 48, ottave: 2, nomi: "it", sel: [], bpm: 80, batt: 4, metro: false, bordone: false });

/** Quante ottave al massimo da `da` restando sui campioni (1-4). */
export const ottaveMax = (da) => Math.max(1, Math.min(4, Math.floor((MIDI_MAX - da) / 12)));
export const limitaBpm = (n) => Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(Number(n) || 0) || STATO_INIZIALE.bpm));

/** Nomi delle note: «Do Re Mi» (it) o «C D E» (en); l'ottava compare sul Do (come sui pianoforti didattici). */
const IT = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const EN = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const classe = (m) => ((m % 12) + 12) % 12;
const ottava = (m) => Math.floor(m / 12) - 1;
/** Etichetta sul tasto: vuota con «no». */
export function etichetta(midi, modo) {
  if (modo === "no") return "";
  const n = (modo === "en" ? EN : IT)[classe(midi)];
  return classe(midi) === 0 ? `${n}${ottava(midi)}` : n;
}
/** Nome completo con ottava (per le frasi e per chi usa lo screen reader). */
export const nomeCompleto = (midi, modo = "it") => `${(modo === "en" ? EN : IT)[classe(midi)]}${ottava(midi)}`;

/** Nomi degli intervalli per semitoni (0-12), come nel capitolo «Gli intervalli». */
export const NOMI_INTERVALLO = ["unisono", "seconda minore", "seconda maggiore", "terza minore", "terza maggiore", "quarta giusta", "tritono",
  "quinta giusta", "sesta minore", "sesta maggiore", "settima minore", "settima maggiore", "ottava"];
export const nomeIntervallo = (semitoni) => NOMI_INTERVALLO[semitoni] || "";

const plurale = (n) => `${n} ${n === 1 ? "semitono" : "semitoni"}`;

/** La frase sotto la tastiera per 0, 1 o 2 note scelte. Pura. */
export function lettura(sel, modo = "it") {
  const m = modo === "en" ? "en" : "it";
  if (!sel.length) return "Tocca un tasto per ascoltarlo. Con un secondo tasto leggi l'intervallo.";
  if (sel.length === 1) return `${nomeCompleto(sel[0], m)}: nota di partenza. Tocca un secondo tasto per leggere l'intervallo.`;
  const d = Math.abs(sel[1] - sel[0]);
  const verso = d === 0 ? "stessa nota" : sel[1] > sel[0] ? `sale di ${plurale(d)}` : `scende di ${plurale(d)}`;
  const nome = nomeIntervallo(d);
  return `${nomeCompleto(sel[0], m)} → ${nomeCompleto(sel[1], m)} · ${verso}${nome && d ? ` · ${nome}` : ""}`;
}

/** Aggiunge un tasto alla scelta: al terzo tocco si ricomincia da quel tasto. Pura. */
export const scegli = (sel, midi) => (sel.length >= 2 ? [midi] : [...sel, midi]);

/** Tasti del computer (per codice fisico, indipendente dal layout): scostamento in semitoni dal Do di partenza. */
const TASTI_PC = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16 };
/** MIDI del tasto suonato dal computer, o null se il codice non e' un tasto o cade fuori dalla tastiera mostrata. */
export function midiDaCodice(code, da, ottave) {
  const o = TASTI_PC[code];
  if (o === undefined) return null;
  const m = da + o;
  return m <= da + 12 * ottave ? m : null;
}

/** Nome dell'andamento per i battiti al minuto (circa: valgono per il battito di un quarto). */
const ANDAMENTI = [[44, "Grave"], [60, "Largo"], [76, "Adagio"], [108, "Andante"], [120, "Moderato"], [168, "Allegro"], [Infinity, "Presto"]];
export const nomeAndamento = (bpm) => ANDAMENTI.find(([max]) => bpm < max)[1];

/**
 * «Batti il tempo»: dai tocchi (istanti in ms) ricava i battiti al minuto. Conta solo la serie finale, senza pause lunghe
 * (>2,5 s tra due tocchi la ricomincia), e servono almeno 3 tocchi. Ritorna null se non basta. Pura.
 */
export function bpmDaTocchi(tocchi) {
  let inizio = 0;
  for (let i = 1; i < tocchi.length; i++) if (tocchi[i] - tocchi[i - 1] > 2500) inizio = i;
  const serie = tocchi.slice(Math.max(inizio, tocchi.length - 6));
  if (serie.length < 3) return null;
  const media = (serie[serie.length - 1] - serie[0]) / (serie.length - 1);
  return media > 0 ? limitaBpm(60000 / media) : null;
}

/** Quale battito (0-based) e' accentato: il primo di ogni battuta. */
export const eAccento = (indice, battiti) => indice % battiti === 0;

// --- indirizzo -----------------------------------------------------------------------------------------------------------
const intero = (v) => (/^\d+$/.test(v ?? "") ? Number(v) : null);

/** Stato dall'indirizzo (`?note=60,67&da=48&ottave=2&nomi=en&bpm=90&metro=1&batt=3&nota-lunga=1`), con tutto validato. Pura. */
export function leggiParametri(ricerca = "") {
  const q = new URLSearchParams(ricerca);
  const s = { ...STATO_INIZIALE, sel: [] };
  const note = (q.get("note") || "").split(",").map(intero).filter((n) => n !== null && n >= 24 && n <= 102).slice(0, 2);
  const da = intero(q.get("da"));
  if (DA_VALIDI.includes(da)) s.da = da;
  else if (note.length) s.da = Math.max(DA_VALIDI[0], Math.min(DA_VALIDI[DA_VALIDI.length - 1], 12 * Math.floor(Math.min(...note) / 12)));
  const ott = intero(q.get("ottave"));
  if (ott) s.ottave = ott;
  else if (note.length) s.ottave = Math.max(1, Math.ceil((Math.max(...note) - s.da) / 12));
  s.ottave = Math.max(1, Math.min(ottaveMax(s.da), s.ottave));
  s.sel = note.filter((n) => n >= s.da && n <= s.da + 12 * s.ottave);
  if (MODI_NOMI.includes(q.get("nomi"))) s.nomi = q.get("nomi");
  const bpm = intero(q.get("bpm"));
  if (bpm) s.bpm = limitaBpm(bpm);
  const b = intero(q.get("batt"));
  if (BATTITI.includes(b)) s.batt = b;
  s.metro = q.get("metro") === "1";
  s.bordone = q.get("nota-lunga") === "1";
  return s;
}

/** L'indirizzo (solo la parte dopo «?») che descrive lo stato, omettendo cio' che e' predefinito. Pura. */
export function parametriDa(s) {
  const p = new URLSearchParams();
  if (s.sel.length) p.set("note", s.sel.join(","));
  // con delle note scelte da e ottave vanno sempre scritti: leggendo, senza di loro si ricaverebbero dalle note e la tastiera si sposterebbe
  if (s.da !== STATO_INIZIALE.da || s.sel.length) p.set("da", s.da);
  if (s.ottave !== STATO_INIZIALE.ottave || s.sel.length) p.set("ottave", s.ottave);
  if (s.nomi !== STATO_INIZIALE.nomi) p.set("nomi", s.nomi);
  if (s.metro) { p.set("metro", "1"); p.set("bpm", s.bpm); if (s.batt !== STATO_INIZIALE.batt) p.set("batt", s.batt); }
  if (s.bordone) p.set("nota-lunga", "1");
  return p.toString();
}
