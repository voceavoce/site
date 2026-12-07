// Tastiera di pianoforte in SVG per mostrare gli intervalli (pagine /teoria/). Funzioni PURE (nessun DOM) usate sia dal build sia dal
// browser (strumento di allenamento, strumento.js): producono una stringa, la usa il
// filtro `tastiera` di Eleventy al build, quindi la tastiera c'e' anche senza JavaScript; il JS della pagina si limita ad
// accendere i tasti mentre la clip suona (audio.js). Solo numeri e nomi nostri nell'SVG: niente testo dell'utente.
// Accessibilita': l'SVG e' decorativo (aria-hidden); a parole dice tutto la didascalia. Le note si distinguono anche senza
// colore: numero (1, 2) per le note una dopo l'altra, punto per quelle insieme, e bordo piu' spesso.

const NOMI = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const NERO = new Set([1, 3, 6, 8, 10]);
const LARGO = 28;          // un tasto bianco
const ALTO = 92;
const LARGO_NERO = 18;
const ALTO_NERO = 58;

export const nomeNota = (midi) => `${NOMI[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
export const eNero = (midi) => NERO.has(((midi % 12) + 12) % 12);

/** Da Do a Do che contiene tutte le note (almeno un'ottava): {lo, hi} in MIDI. */
export function estensione(midi) {
  const min = Math.min(...midi), max = Math.max(...midi);
  const lo = 12 * Math.floor(min / 12);
  return { lo, hi: lo + 12 * Math.max(1, Math.ceil((max - lo) / 12)) };
}

/** Disposizione dei tasti: [{midi, nero, x, w, h}] e larghezza totale. I bianchi per primi, poi i neri (sopra). */
export function disposizione(lo, hi) {
  const bianchi = [], neri = [];
  let n = 0;
  for (let m = lo; m <= hi; m++) {
    if (eNero(m)) neri.push({ midi: m, nero: true, x: n * LARGO - LARGO_NERO / 2, w: LARGO_NERO, h: ALTO_NERO });
    else bianchi.push({ midi: m, nero: false, x: n++ * LARGO, w: LARGO, h: ALTO });
  }
  return { tasti: [...bianchi, ...neri], larghezza: n * LARGO };
}

/**
 * Cosa mostrare di una clip ([[inizio_ms, durata_ms, midi], ...]): note in ordine, se insieme o una dopo l'altra, semitoni.
 * `numeri`: per le note una dopo l'altra, la posizione (1, 2, ...) di ogni altezza.
 */
export function descriviClip(note) {
  const ordinate = [...note].sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  const midi = ordinate.map((n) => n[2]);
  const insieme = ordinate.length > 1 && ordinate.every((n) => n[0] === ordinate[0][0]);
  const numeri = new Map();
  if (!insieme && ordinate.length > 1) ordinate.forEach((n, i) => { if (!numeri.has(n[2])) numeri.set(n[2], i + 1); });
  const semitoni = ordinate.length > 1 ? Math.abs(midi[midi.length - 1] - midi[0]) : 0;
  return { midi, insieme, numeri, semitoni, sale: midi.length > 1 ? midi[midi.length - 1] > midi[0] : null };
}

const plurale = (n) => `${n} ${n === 1 ? "semitono" : "semitoni"}`;

/**
 * La didascalia a parole (e' anche cio' che legge lo screen reader). `nomi` (facoltativo): un nome per nota, nell'ordine in cui
 * suonano, quando il nome dal tasto non basta (Re♭4 e Do♯4 sono lo stesso tasto: il capitolo sulle alterazioni li distingue).
 */
export function didascalia(note, nomi = null) {
  const d = descriviClip(note);
  const nome = (m, i) => (Array.isArray(nomi) && nomi[i]) || nomeNota(m);
  if (d.midi.length === 1) return `${nome(d.midi[0], 0)}: la nota di riferimento`;
  if (d.insieme) return `${d.midi.map(nome).join(" + ")} suonate insieme · ${plurale(d.semitoni)}`;
  const verso = d.semitoni === 0 ? "stessa nota" : `${d.sale ? "sale" : "scende"} di ${plurale(d.semitoni)}`;
  return `${d.midi.map(nome).join(" → ")} · ${verso}`;
}

/** Le altezze distinte di una clip, nell'ordine in cui suonano, per l'indirizzo dello strumento: «60,67». Pura. */
export function parametroNote(note) {
  if (!Array.isArray(note)) return "";
  const viste = [];
  for (const n of [...note].sort((a, b) => a[0] - b[0] || a[2] - b[2])) if (!viste.includes(n[2])) viste.push(n[2]);
  return viste.join(",");
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** `<figure>` con la tastiera e la didascalia. `id` = id della clip (serve al JS per accendere i tasti); `nomi`: vedi didascalia. */
export function tastieraHtml(note, id = "", nomi = null) {
  if (!Array.isArray(note) || !note.length) return "";
  const d = descriviClip(note);
  const { lo, hi } = estensione(d.midi);
  const { tasti, larghezza } = disposizione(lo, hi);
  const marcato = new Set(d.midi);
  const parti = [];
  for (const t of tasti) {
    const cls = `tasto ${t.nero ? "tasto--nero" : "tasto--bianco"}${marcato.has(t.midi) ? " tasto--nota" : ""}`;
    parti.push(`<rect class="${cls}" data-midi="${t.midi}" x="${t.x}" y="0" width="${t.w}" height="${t.h}" rx="3"/>`);
  }
  for (const t of tasti) {
    if (!t.nero && t.midi % 12 === 0) parti.push(`<text class="tasto__nome" x="${t.x + t.w / 2}" y="${ALTO - 5}" text-anchor="middle">${nomeNota(t.midi)}</text>`);
  }
  for (const t of tasti) {
    if (!marcato.has(t.midi)) continue;
    const cx = t.x + t.w / 2, cy = t.nero ? ALTO_NERO - 16 : ALTO - 32;
    const num = d.numeri.get(t.midi);
    parti.push(`<g class="tasto__segno" data-midi="${t.midi}"><circle cx="${cx}" cy="${cy}" r="${num ? 9 : 5}"/>${num ? `<text x="${cx}" y="${cy + 4}" text-anchor="middle">${num}</text>` : ""}</g>`);
  }
  const testo = didascalia(note, nomi);
  return `<figure class="tastiera"${id ? ` data-clip="${esc(id)}"` : ""}>` +
    `<svg class="tastiera__svg" viewBox="-1 -1 ${larghezza + 2} ${ALTO + 2}" aria-hidden="true" focusable="false">${parti.join("")}</svg>` +
    `<figcaption class="tastiera__nota">${esc(testo)}</figcaption></figure>`;
}
