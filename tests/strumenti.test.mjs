import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { scegliStrumenti, guadagnoRuolo } from "../src/assets/js/study/strumenti.js";
import { LEVEL } from "../src/assets/js/study/synth.js";
import { checkNote, checkManifest } from "../src/_lib/studio.js";

const IDS = ["pianoforte", "organo", "coro", "voce", "flauto", "archi"];
const tracce = [
  { chiave: "soprano", tipo: "voce" }, { chiave: "alto", tipo: "voce" },
  { chiave: "accompagnamento", tipo: "accompagnamento" },
];

test("strumenti: predefiniti per linea (voci e accompagnamento diversi)", () => {
  assert.deepEqual(scegliStrumenti(tracce, "coro", IDS), { soprano: "pianoforte", alto: "pianoforte", accompagnamento: "organo" });
  assert.deepEqual(scegliStrumenti(tracce, "arie", IDS), { soprano: "flauto", alto: "flauto", accompagnamento: "pianoforte" });
  assert.deepEqual(scegliStrumenti(tracce, "linea-sconosciuta", IDS).soprano, "pianoforte");
});

test("strumenti: la linea al singolare dei manifest («aria», «metodo») vale come arie e metodi", () => {
  const flauto = { soprano: "flauto", alto: "flauto", accompagnamento: "pianoforte" };
  assert.deepEqual(scegliStrumenti(tracce, "aria", IDS), flauto);
  assert.deepEqual(scegliStrumenti(tracce, "metodo", IDS), flauto);
});

test("strumenti: le preferenze valgono per tipo o per traccia, se lo strumento esiste ancora", () => {
  const r = scegliStrumenti(tracce, "coro", IDS, { voce: "coro", alto: "archi", accompagnamento: "non-esiste" });
  assert.deepEqual(r, { soprano: "coro", alto: "archi", accompagnamento: "organo" });
});

test("strumenti: il catalogo spedito e' coerente con i file", () => {
  const dir = new URL("../src/assets/strumenti/", import.meta.url);
  const cat = JSON.parse(readFileSync(new URL("strumenti.json", dir), "utf8"));
  assert.equal(cat.schema, 1);
  assert.deepEqual(cat.strumenti.map((s) => s.id), IDS);
  let peso = 0;
  for (const s of cat.strumenti) {
    const f = new URL(s.file, dir);
    assert.ok(existsSync(f), s.file);
    peso += statSync(f).size;
    assert.equal(s.note.length > 10, true);
    for (const l of ["it", "en", "es", "de", "fr"]) assert.ok(s.nome[l], `${s.id} ${l}`);
    if (s.loop) {
      assert.equal(s.loop.length, s.note.length);
      for (const [a, b] of s.loop) assert.ok(a > 0 && b > a && b < s.slot, `${s.id} loop`);
    }
  }
  assert.ok(peso < 5 * 1024 * 1024, `campioni: ${peso} byte, il limite concordato e' ~5 MB`);
  assert.ok(existsSync(new URL("LICENSE-GeneralUser-GS.txt", dir)), "licenza del soundfont da spedire");
});

const manifest = { tracce: [{ chiave: "soprano" }, { chiave: "alto" }] };
test("note.json: controlli di contratto", () => {
  const ok = { schema: 1, fine: 10, parti: [{ chiave: "soprano", note: [[500, 1000, 60], [1500, 500, 62]] }] };
  assert.doesNotThrow(() => checkNote("x", ok, manifest));
  const male = (m) => assert.throws(() => checkNote("x", structuredClone(m), manifest));
  male({ ...ok, schema: 2 });
  assert.doesNotThrow(() => checkNote("x", { ...ok, parti: [...ok.parti, { chiave: "tenore", note: [[0, 100, 60]] }] }, manifest)); // parte senza traccia: ignorata
  male({ ...ok, parti: [{ chiave: "soprano", note: [] }, { chiave: "soprano", note: [] }] }); // ripetuta
  male({ ...ok, parti: [{ chiave: "soprano", note: [[1500, 100, 60], [500, 100, 60]] }] });
  male({ ...ok, parti: [{ chiave: "soprano", note: [[0, 0, 60]] }] });
  male({ ...ok, parti: [{ chiave: "soprano", note: [[0, 100, 200]] }] });
  male({ ...ok, parti: [{ chiave: "soprano", note: [[11000, 100, 60]] }] });
  male({ ...ok, parti: [{ chiave: "soprano", note: [[0.5, 100, 60]] }] });
  assert.doesNotThrow(() => checkNote("x", { ...ok, parti: [{ chiave: "soprano", note: [[0, 100, 60, 33], [100, 100, 62, 112]] }] }, manifest)); // velocita' facoltativa
  male({ ...ok, parti: [{ chiave: "soprano", note: [[0, 100, 60, 0]] }] });
  male({ ...ok, parti: [{ chiave: "soprano", note: [[0, 100, 60, 128]] }] });
});

test("manifest senza_audio: le tracce non hanno file; altrimenti il file e' obbligatorio", () => {
  const sync = { battute: [{ m: 0, numero: "1", t: 0.5 }], fine: 5 };
  const base = { schema: 1, slug: "x", sync: "sync.json" };
  const tracce = [{ voce: "S", chiave: "soprano", tipo: "voce" }];
  assert.doesNotThrow(() => checkManifest("x", { ...base, senza_audio: true, tracce }, sync));
  assert.throws(() => checkManifest("x", { ...base, tracce }, sync), /senza "file"/);
  assert.doesNotThrow(() => checkManifest("x", { ...base, tracce: [{ ...tracce[0], file: "x/v1/soprano.opus" }] }, sync));
});

// Equilibrio deciso il 07/12/2026 sulle misure nel browser (Ave verum Mozart, 4 voci + organo, finestra di 25 s):
// prima voci pianoforte -9,7 dBFS RMS con picchi a +7,7 (saturazione), accompagnamento organo solo 6 dB sotto; il pianoforte a
// pari note era 6,5 dB piu' forte dell'organo e degli altri strumenti. Questo test legge il FILE SPEDITO: un default cambiato
// nel catalogo o nel codice senza rifare le misure deve fallire qui.
test("strumenti: equilibrio dei livelli nel catalogo spedito (pianoforte, ruolo accompagnamento, livello)", () => {
  const cat = JSON.parse(readFileSync(new URL("../src/assets/strumenti/strumenti.json", import.meta.url), "utf8"));
  const g = Object.fromEntries(cat.strumenti.map((s) => [s.id, s.guadagno]));
  assert.equal(g.pianoforte, 0.5); // -6 dB: a pari note torna al livello degli strumenti tenuti
  for (const id of ["organo", "coro", "voce", "flauto", "archi"]) assert.equal(g[id], 1.0, id);
  assert.equal(cat.guadagno_accompagnamento, 0.25); // -12 dB: l'organo e' ciclico e dura, il pianoforte decade: a -8 dB dopo ~1,5 s l'organo copriva le voci
  assert.equal(guadagnoRuolo(cat, "accompagnamento"), 0.25);
  assert.equal(guadagnoRuolo(cat, "voce"), 1);
  assert.equal(guadagnoRuolo({}, "accompagnamento"), 1); // catalogo senza il campo: nessuna attenuazione
  assert.equal(guadagnoRuolo(undefined, "accompagnamento"), 1);
  assert.equal(LEVEL, 0.8); // era 1,5: picco del mix ai predefiniti da +7,8 a -3,8 dBFS
});
