// Gli esempi «Nel repertorio» dei capitoli di teoria, verificati sulle NOTE VERE dell'edizione di studio del sito
// (content/player/<slug>/score.musicxml e note.json), non sul ricordo: se l'edizione cambia, il test lo dice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const leggi = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const capitolo = (id) => JSON.parse(leggi(`content/teoria/${id}.json`));
const NOMI = { C: "do", D: "re", E: "mi", F: "fa", G: "sol", A: "la", B: "si" };
const SEGNO = { 1: "♯", "-1": "♭", 0: "" };

/** Note di una battuta di una parte: [{nome: "sol♯", ottava, scritto: "sharp"|null, sillaba}] (pause e accordi esclusi). */
function battuta(slug, voce, numero) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  const parte = doc.querySelector(`part[id="${sp.getAttribute("id")}"]`);
  const m = [...parte.querySelectorAll(":scope > measure")].find((x) => x.getAttribute("number") === String(numero));
  return [...m.querySelectorAll(":scope > note")].filter((n) => n.querySelector("pitch") && !n.querySelector("chord")).map((n) => ({
    nome: NOMI[n.querySelector("step").textContent] + SEGNO[String(Number(n.querySelector("alter")?.textContent || 0))],
    ottava: Number(n.querySelector("octave").textContent),
    scritto: n.querySelector("accidental")?.textContent || null,
    sillaba: n.querySelector("lyric text")?.textContent || null,
  }));
}
const armatura = (slug) => Number(leggi(`content/player/${slug}/score.musicxml`).match(/<fifths>(-?\d+)<\/fifths>/)[1]);

test("capitolo 6: Hallelujah di Handel, contralto, battuta 62: il secondo sol♯ non ha il segno, alla 63 torna scritto", () => {
  const r = capitolo("toni-semitoni-alterazioni").sezioni.find((s) => s.id === "battuta").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: "hallelujah-handel", voce: "A", battuta: 62 });
  assert.equal(armatura("hallelujah-handel"), 2, "re maggiore: fa♯ e do♯ in armatura, il sol♯ e' un'alterazione");
  const b62 = battuta("hallelujah-handel", "A", 62);
  assert.deepEqual(b62.map((n) => n.nome), ["la", "sol♯", "mi", "mi", "la", "sol♯", "mi", "mi"]);
  const sol = b62.filter((n) => n.nome === "sol♯");
  assert.deepEqual(sol.map((n) => [n.scritto, n.sillaba]), [["sharp", "er,"], [null, "jah,"]]);
  assert.equal(sol[0].ottava, sol[1].ottava, "stessa altezza sul rigo");
  const b63 = battuta("hallelujah-handel", "A", 63);
  assert.deepEqual(b63.filter((n) => n.nome === "sol♯").map((n) => n.scritto), ["sharp"]);
  // e la stessa battuta nelle note del player (audio): la, sol♯, mi, mi, la, sol♯, mi, mi
  const sync = JSON.parse(leggi("content/player/hallelujah-handel/sync.json")).battute;
  const [t0, t1] = ["62", "63"].map((k) => sync.find((b) => b.numero === k).t * 1000);
  const alto = JSON.parse(leggi("content/player/hallelujah-handel/note.json")).parti.find((p) => p.voce === "A");
  assert.deepEqual(alto.note.filter((n) => n[0] >= t0 - 5 && n[0] < t1 - 5).map((n) => n[2]), [69, 68, 64, 64, 69, 68, 64, 64]);
});

test("capitolo 7: The First Nowell (Stainer), soprano, battute 1-3: la scala di do maggiore intera, da «first» ad «an-»", () => {
  const r = capitolo("scala-maggiore").sezioni.find((s) => s.id === "forma").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: "the-first-nowell-stainer", voce: "S", battuta: 1 });
  const xml = leggi("content/player/the-first-nowell-stainer/score.musicxml");
  assert.doesNotMatch(xml, /<fifths>\s*-?[1-9]/, "nessuna alterazione in armatura");
  assert.doesNotMatch(xml, /<alter>/, "nessuna nota alterata in tutto il brano: do maggiore");
  const note = [1, 2, 3].flatMap((k) => battuta("the-first-nowell-stainer", "S", k).map((n) => ({ ...n, b: k })));
  const da = note.findIndex((n) => n.sillaba === "first");
  const scala = note.slice(da, da + 8);
  assert.deepEqual(scala.map((n) => `${n.nome}${n.ottava}`), ["do4", "re4", "mi4", "fa4", "sol4", "la4", "si4", "do5"]);
  assert.deepEqual([scala[0].b, scala[7].b], [1, 3]);
  assert.equal(scala[7].sillaba, "an");
  assert.deepEqual([scala[2].b, scala[3].b, scala[6].b], [2, 2, 3], "mi–fa alla battuta 2, si–do alla 3");
  // la tonica: l'accordo finale e' do-mi-sol, con il do al basso
  const parti = JSON.parse(leggi("content/player/the-first-nowell-stainer/note.json")).parti.filter((p) => p.tipo === "voce");
  const ultime = Object.fromEntries(parti.map((p) => [p.voce, p.note[p.note.length - 1][2] % 12]));
  assert.equal(ultime.B, 0);
  assert.deepEqual([...new Set(Object.values(ultime))].sort((a, b) => a - b), [0, 4, 7]);
  const sop = JSON.parse(leggi("content/player/the-first-nowell-stainer/note.json")).parti.find((p) => p.voce === "S").note;
  assert.deepEqual(sop.slice(2, 10).map((n) => n[2]), [60, 62, 64, 65, 67, 69, 71, 72]);
});
