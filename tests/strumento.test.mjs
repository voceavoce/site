// Strumento di allenamento (/teoria/strumento/): la logica pura (strumento-lib.js, tastiera.js). L'interfaccia e l'audio sono
// provati in Chromium da tests/e2e/strumento.spec.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {
  STATO_INIZIALE, DA_VALIDI, ottaveMax, limitaBpm, etichetta, nomeCompleto, nomeIntervallo, lettura, scegli, midiDaCodice,
  nomeAndamento, bpmDaTocchi, eAccento, leggiParametri, parametriDa,
} from "../src/assets/js/gioco/strumento-lib.js";
import { parametroNote } from "../src/assets/js/gioco/tastiera.js";

test("strumento: le ottave possibili non escono dai campioni del pianoforte (fino a Do7)", () => {
  assert.deepEqual(DA_VALIDI.map(ottaveMax), [4, 4, 3]);          // Do2 e Do3: 4 ottave; Do4: 3 (Do7 e' il limite)
  assert.ok(DA_VALIDI.every((da) => da + 12 * ottaveMax(da) <= 96));
});

test("strumento: nomi delle note: Do Re Mi o C D E, ottava sul Do; nome completo sempre con ottava", () => {
  assert.equal(etichetta(60, "it"), "Do4");
  assert.equal(etichetta(62, "it"), "Re");
  assert.equal(etichetta(60, "en"), "C4");
  assert.equal(etichetta(67, "en"), "G");
  assert.equal(etichetta(60, "no"), "");
  assert.equal(nomeCompleto(66), "Fa♯4");
  assert.equal(nomeCompleto(66, "en"), "F♯4");
  assert.equal(nomeCompleto(48), "Do3");
});

test("strumento: la frase sotto la tastiera per nessuna, una o due note", () => {
  assert.match(lettura([]), /Tocca un tasto/);
  assert.equal(lettura([60]), "Do4: nota di partenza. Tocca un secondo tasto per leggere l'intervallo.");
  assert.equal(lettura([60, 67]), "Do4 → Sol4 · sale di 7 semitoni · quinta giusta");
  assert.equal(lettura([72, 65]), "Do5 → Fa4 · scende di 7 semitoni · quinta giusta");
  assert.equal(lettura([60, 66]), "Do4 → Fa♯4 · sale di 6 semitoni · tritono");
  assert.equal(lettura([60, 61]), "Do4 → Do♯4 · sale di 1 semitono · seconda minore");
  assert.equal(lettura([60, 60]), "Do4 → Do4 · stessa nota");
  assert.equal(lettura([60, 67], "en"), "C4 → G4 · sale di 7 semitoni · quinta giusta");
  assert.equal(nomeIntervallo(12), "ottava");
  assert.equal(nomeIntervallo(13), "", "oltre l'ottava non si inventa un nome");
});

test("strumento: tre tocchi ricominciano la scelta dall'ultimo", () => {
  assert.deepEqual(scegli([], 60), [60]);
  assert.deepEqual(scegli([60], 67), [60, 67]);
  assert.deepEqual(scegli([60, 67], 64), [64]);
});

test("strumento: tasti del computer per codice fisico, dentro la tastiera mostrata", () => {
  assert.equal(midiDaCodice("KeyA", 48, 2), 48);
  assert.equal(midiDaCodice("KeyW", 48, 2), 49);                  // il primo nero
  assert.equal(midiDaCodice("KeyK", 48, 1), 60);                  // il Do dopo
  assert.equal(midiDaCodice("KeyO", 48, 1), null, "il Do# oltre il Do finale non c'e' su 1 ottava");
  assert.equal(midiDaCodice("Semicolon", 48, 2), 64);
  assert.equal(midiDaCodice("KeyZ", 48, 2), null);
  assert.equal(midiDaCodice("Space", 48, 2), null);
});

test("metronomo: limiti, andamento e «batti il tempo»", () => {
  assert.equal(limitaBpm(10), 30);
  assert.equal(limitaBpm(500), 200);
  assert.equal(limitaBpm("90"), 90);
  assert.equal(limitaBpm("boh"), STATO_INIZIALE.bpm);
  assert.deepEqual([40, 60, 72, 100, 112, 140, 190].map(nomeAndamento), ["Grave", "Adagio", "Adagio", "Andante", "Moderato", "Allegro", "Presto"]);
  assert.equal(nomeAndamento(50), "Largo");
  assert.equal(bpmDaTocchi([0, 500]), null, "servono almeno 3 tocchi");
  assert.equal(bpmDaTocchi([0, 500, 1000, 1500]), 120);
  assert.equal(bpmDaTocchi([0, 1000, 2000]), 60);
  assert.equal(bpmDaTocchi([0, 400, 800, 6000, 6500, 7000]), 120, "una pausa lunga ricomincia la serie");
  assert.equal(bpmDaTocchi([0, 100, 200, 300]), 200, "mai oltre il massimo");
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => eAccento(i, 4)), [true, false, false, false, true]);
  assert.deepEqual([0, 1, 2].map((i) => eAccento(i, 3)), [true, false, false]);
});

test("strumento: l'indirizzo e' la sola memoria; valori sbagliati si ignorano", () => {
  assert.deepEqual(leggiParametri(""), STATO_INIZIALE);
  const s = leggiParametri("?note=60,67");
  assert.deepEqual([s.da, s.ottave, s.sel], [60, 1, [60, 67]], "link dalla lezione: la tastiera parte dal Do4 e la quinta do-sol sta in 1 ottava");
  const u = leggiParametri("?note=48,67");
  assert.deepEqual([u.da, u.ottave], [48, 2], "do3-sol4: servono due ottave da Do3");
  const t = leggiParametri("?note=48,72&da=36&ottave=1");
  assert.deepEqual(t.sel, [48], "le note fuori dalla tastiera mostrata si scartano");
  assert.equal(leggiParametri("?da=999&ottave=99").ottave, ottaveMax(48), "ottave oltre il limite si riportano al massimo");
  assert.equal(leggiParametri("?da=60&ottave=4").ottave, 3, "da Do4 al massimo 3 ottave");
  assert.equal(leggiParametri("?note=1,2,abc,60").sel.length, 1, "note fuori dai campioni e non numeriche");
  assert.equal(leggiParametri("?nomi=boh").nomi, "it");
  assert.equal(leggiParametri("?nomi=en").nomi, "en");
  assert.equal(leggiParametri("?bpm=5000").bpm, 200);
  assert.equal(leggiParametri("?batt=7").batt, 4);
  const m = leggiParametri("?metro=1&bpm=96&batt=3&nota-lunga=1");
  assert.deepEqual([m.metro, m.bpm, m.batt, m.bordone], [true, 96, 3, true]);
});

test("strumento: lo stato diventa indirizzo e torna uguale (andata e ritorno)", () => {
  assert.equal(parametriDa(STATO_INIZIALE), "", "tutto predefinito: indirizzo pulito");
  const stati = [
    { ...STATO_INIZIALE, sel: [60, 67] },
    { ...STATO_INIZIALE, da: 60, ottave: 3, nomi: "en", sel: [] },
    { ...STATO_INIZIALE, metro: true, bpm: 96, batt: 3, bordone: true, sel: [48] },
  ];
  for (const s of stati) assert.deepEqual(leggiParametri(parametriDa(s)), s);
  assert.ok(!parametriDa({ ...STATO_INIZIALE, bpm: 150 }).includes("bpm"), "il tempo conta solo col metronomo acceso");
});

test("lezioni: il link «Provala sulla tastiera» porta le altezze distinte nell'ordine in cui suonano", () => {
  assert.equal(parametroNote([[0, 1000, 60], [1000, 1600, 67]]), "60,67");
  assert.equal(parametroNote([[0, 2200, 66], [0, 2200, 60]]), "60,66", "insieme: dalla piu' grave");
  assert.equal(parametroNote([[0, 1600, 60]]), "60");
  assert.equal(parametroNote([[0, 1000, 60], [1000, 1600, 60]]), "60", "stessa nota due volte");
  assert.equal(parametroNote(null), "");
});
