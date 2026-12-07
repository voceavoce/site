import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { validate } from "../scripts/validate-content.mjs";
import { pa11yEntry, sampleUrls, capitoliTeoria } from "../scripts/a11y-urls.mjs";

const brano = (slug, extra = {}) => ({
  schema: 1, slug, linea: "coro", rank: "1", ranks: ["1"], titolo: "T", generi: [],
  voci: [{ voce: "S", video_id: "abcdefghijk", pubblica_dal: "2026-12-16T15:30:00Z" }],
  ...extra,
});

function fixture(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "vav-"));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}
const run = (files) => {
  const dir = fixture(files);
  try { return validate(dir).errors; } finally { rmSync(dir, { recursive: true, force: true }); }
};
const has = (errs, re) => assert.ok(errs.some((e) => re.test(e)), `atteso ${re} in:\n${errs.join("\n")}`);

test("contenuto valido", () => {
  const errs = run({
    "generated/brani/a-b.json": brano("a-b", { pubblica_dal: undefined }),
    "generated/compositori.json": { x: { id: "x", brani: ["a-b"] } },
    "generated/opere.json": { o: { id: "o", brani: ["a-b"] } },
    "curated/a-b.yaml": "traduzioni:\n  en:\n    testo: Hello\n    credit: Me\n    license: CC BY 4.0\naffiliazioni:\n  - vendor: X\n    url: https://x.example/a\n",
  });
  assert.deepEqual(errs, []);
});

test("pubblica_dal null ammesso", () => {
  const b = brano("a-b"); b.voci[0].pubblica_dal = null;
  assert.deepEqual(run({ "generated/brani/a-b.json": b }), []);
});

test("campi obbligatori, enum, video_id, voci vuote", () => {
  has(run({ "generated/brani/a-b.json": { schema: 1, slug: "a-b" } }), /linea|required/);
  has(run({ "generated/brani/a-b.json": brano("a-b", { linea: "x" }) }), /linea/);
  const b = brano("a-b"); b.voci[0].video_id = "corto";
  has(run({ "generated/brani/a-b.json": b }), /video_id/);
  has(run({ "generated/brani/a-b.json": brano("a-b", { voci: [] }) }), /voci/);
  const d = brano("a-b"); d.voci[0].pubblica_dal = "ieri";
  has(run({ "generated/brani/a-b.json": d }), /pubblica_dal/);
});

test("slug non valido o diverso dal nome file", () => {
  has(run({ "generated/brani/a-b.json": brano("altro") }), /diverso dal nome file/);
  has(run({ "generated/brani/A_b.json": brano("A_b") }), /slug/);
});

test("JSON rotto", () => {
  has(run({ "generated/brani/a-b.json": "{ no" }), /JSON non valido/);
});

test("compositori e opere citano brani inesistenti", () => {
  const errs = run({
    "generated/brani/a-b.json": brano("a-b"),
    "generated/compositori.json": { x: { id: "x", brani: ["fantasma"] } },
    "generated/opere.json": { o: { id: "o", brani: ["fantasma2"] } },
  });
  has(errs, /fantasma"/); has(errs, /fantasma2/);
});

test("curated: orfano, lingua ammessa, campi obbligatori, https", () => {
  const base = { "generated/brani/a-b.json": brano("a-b") };
  has(run({ ...base, "curated/zzz.yaml": "nota: {}\n" }), /orfano/);
  has(run({ ...base, "curated/a-b.yaml": "traduzioni:\n  pt:\n    testo: x\n    credit: c\n    license: l\n" }), /pt|propertyName/);
  has(run({ ...base, "curated/a-b.yaml": "traduzioni:\n  en:\n    testo: x\n" }), /credit|license/);
  has(run({ ...base, "curated/a-b.yaml": "affiliazioni:\n  - vendor: X\n    url: http://x.example\n" }), /url/);
  has(run({ ...base, "curated/a-b.yaml": "affiliazioni:\n  - url: https://x.example\n" }), /vendor/);
  has(run({ ...base, "curated/a-b.yaml": "a: [\n" }), /YAML/);
});

test("contenuto reale del repo", () => {
  assert.deepEqual(validate().errors, []);
});

test("a11y-urls: home, ricerca nelle 5 lingue, un indice e le pagine di teoria (tutti i capitoli, in ordine)", () => {
  const urls = sampleUrls("http://x:1", "/inesistente");
  const capitoli = capitoliTeoria();
  assert.ok(capitoli.includes("/teoria/intervalli/"));
  assert.deepEqual(urls, ["/", "/en/", "/es/", "/de/", "/fr/", "/cerca/", "/en/search/", "/es/buscar/", "/de/suche/", "/fr/recherche/", "/autori/", "/teoria/", ...capitoli, "/teoria/strumento/"].map((p) => "http://x:1" + p));
});
test("a11y-urls: i capitoli di teoria si leggono da content/teoria in ordine di capitolo", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "teoria-"));
  try {
    writeFileSync(path.join(dir, "b.json"), JSON.stringify({ id: "dopo", ordine: 8 }));
    writeFileSync(path.join(dir, "a.json"), JSON.stringify({ id: "prima", ordine: 6 }));
    mkdirSync(path.join(dir, "clip"));
    assert.deepEqual(capitoliTeoria(dir), ["/teoria/prima/", "/teoria/dopo/"]);
    assert.deepEqual(capitoliTeoria(path.join(dir, "manca")), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("teoria: validate-content rifiuta per costruzione clip, figure, link, segnaposto e nomi di file sbagliati", async () => {
  const { cpSync, readFileSync: leggi, renameSync } = await import("node:fs");
  const reale = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../content");
  // catalogo e player si copiano una volta; i capitoli si ricopiano intatti per ogni caso
  const dir = mkdtempSync(path.join(tmpdir(), "vav-teoria-"));
  for (const sub of ["generated", "player"]) cpSync(path.join(reale, sub), path.join(dir, sub), { recursive: true });
  const prova = (rompi) => {
    rmSync(path.join(dir, "teoria"), { recursive: true, force: true });
    cpSync(path.join(reale, "teoria"), path.join(dir, "teoria"), { recursive: true });
    rompi(dir);
    return validate(dir).errors;
  };
  try {
  const cambia = (dir, id, f) => {
    const p = path.join(dir, "teoria", `${id}.json`);
    const c = JSON.parse(leggi(p, "utf8"));
    f(c);
    writeFileSync(p, JSON.stringify(c));
  };
  assert.deepEqual(prova(() => {}), [], "la copia intatta e' valida");
  const ha = (errori, re) => assert.ok(errori.some((e) => re.test(e)), `${re}: ${errori.join(" | ")}`);
  ha(prova((d) => cambia(d, "alto-basso-lungo-corto", (c) => { c.sezioni[0].clip[0].id = "clip-che-non-esiste"; })), /clip clip-che-non-esiste inesistente/);
  ha(prova((d) => cambia(d, "rigo-e-chiavi", (c) => { c.sezioni[0].figura.id = "figura-che-non-esiste"; })), /manca src\/static\/teoria\/figure\/rigo-e-chiavi\/figura-che-non-esiste\.svg/);
  ha(prova((d) => cambia(d, "pulsazione-e-metro", (c) => { c.sezioni.at(-1).link.href = "/teoria/capitolo-4/"; })), /non porta a nessuna pagina/);
  ha(prova((d) => cambia(d, "pulsazione-e-metro", (c) => { c.sezioni[0].paragrafi[0] = "Testo TODO"; })), /segnaposto/);
  ha(prova((d) => cambia(d, "rigo-e-chiavi", (c) => { c.prerequisiti = ["pulsazione-e-metro"]; })), /deve venire prima/);
  ha(prova((d) => cambia(d, "rigo-e-chiavi", (c) => { c.sezioni.find((s) => s.repertorio).repertorio.battuta = 9999; })), /battuta 9999 assente/);
  ha(prova((d) => renameSync(path.join(d, "teoria", "rigo-e-chiavi.json"), path.join(d, "teoria", "chiavi.json"))), /nome del file deve essere l'id/);
  ha(prova((d) => writeFileSync(path.join(d, "teoria", "clip", "rigo-e-chiavi.json"), JSON.stringify({ schema: 1, clip: { "do-centrale": { note: [[0, 100, 60, 300]], durata_ms: 200 } } }))), /nota non valida/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("curated/_comuni: lingue mancanti, credit e nome file", () => {
  const riga = { la: "Amen", it: "Amen", en: "Amen", es: "Amén", de: "Amen", fr: "Amen" };
  const ok = `comune: amen\ncredit: C\nlicense: L\nrighe:\n  - ${JSON.stringify(riga)}\n`;
  assert.deepEqual(run({ "curated/_comuni/amen.yaml": ok }), []);
  const senzaFr = ok.replace(',"fr":"Amen"', "");
  has(run({ "curated/_comuni/amen.yaml": senzaFr }), /manca "fr"/);
  has(run({ "curated/_comuni/amen.yaml": ok.replace("credit: C\n", "") }), /credit\/license/);
  has(run({ "curated/_comuni/altro.yaml": ok }), /diverso dal nome file/);
  has(run({ "curated/_comuni/amen.yaml": "comune: amen\ncredit: C\nlicense: L\nrighe: []\n" }), /nessuna riga/);
});


test("a11y-urls: il player si analizza solo a pannello di caricamento chiuso", () => {
  assert.equal(pa11yEntry("http://x:1/autori/"), "http://x:1/autori/");
  for (const u of ["http://x:1/player/brano/", "http://x:1/en/player/brano/"]) assert.match(pa11yEntry(u).actions[0], /data-loader.*hidden/);
});
