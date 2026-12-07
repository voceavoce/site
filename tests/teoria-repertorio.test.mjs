// Gli esempi «Nel repertorio» dei capitoli di teoria, verificati sulle NOTE VERE dell'edizione di studio del sito
// (content/player/<slug>/score.musicxml e note.json), non sul ricordo: se l'edizione cambia, il test lo dice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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

/** Note (MIDI) di una voce del player tra due battute (estremi inclusi l'inizio, escluso la fine), dal note.json: audio vero. */
function noteTra(slug, voce, da, a) {
  const sync = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute;
  const t = (k) => (sync.find((b) => b.numero === String(k))?.t ?? Infinity) * 1000;
  const p = JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.find((x) => x.voce === voce);
  return p.note.filter((n) => n[0] >= t(da) - 5 && n[0] < t(a) - 5);
}
const chiave = (slug, voce) => {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  const c = doc.querySelector(`part[id="${sp.getAttribute("id")}"] clef`);
  return `${c.querySelector("sign").textContent}${c.querySelector("line").textContent}${c.querySelector("clef-octave-change")?.textContent ?? ""}`;
};

test("capitolo 1: Musica est Dei donum (Lasso) e' un canone: S b. 1, A b. 3 stesse note, T b. 5 un'ottava sotto, B b. 7 come il tenore", () => {
  const r = capitolo("alto-basso-lungo-corto").sezioni.find((s) => s.id === "ottava").repertorio;
  const slug = "musica-est-dei-donum-optimi-lasso";
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 1 });
  const parti = Object.fromEntries(JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.filter((p) => p.tipo === "voce").map((p) => [p.voce, p.note]));
  const sync = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute;
  const battutaDi = (ms) => sync.filter((b) => b.t * 1000 <= ms + 5).at(-1).numero;
  assert.deepEqual(["S", "A", "T", "B"].map((v) => battutaDi(parti[v][0][0])), ["1", "3", "5", "7"], "le entrate");
  const sop = parti.S.map((n) => n[2]);
  const uguali = (v, ottava) => { let k = 0; while (k < parti[v].length && parti[v][k][2] + ottava === sop[k]) k++; return k; };
  // il canone regge fino alla fine (al piu' l'ultima nota cambia): chi e' entrato dopo si ferma prima, sulla nota finale
  assert.ok(uguali("A", 0) >= parti.A.length - 1, "contralto: stesse note del soprano");
  assert.ok(uguali("T", 12) >= parti.T.length - 1, "tenore: un'ottava sotto");
  assert.ok(uguali("B", 12) >= parti.B.length - 1, "basso: come il tenore");
  // «chiudono insieme su una nota lunga»: l'ultima nota di ogni voce finisce nello stesso istante e dura uguale (1,7 s)
  const ultime = ["S", "A", "T", "B"].map((v) => parti[v].at(-1));
  assert.equal(new Set(ultime.map((n) => n[0] + n[1])).size, 1);
  assert.equal(new Set(ultime.map((n) => n[1])).size, 1);
  assert.ok(ultime[0][1] >= 1500, "nota lunga");
  assert.match(r.testo, /chiudono insieme su una nota lunga/);
  assert.match(r.testo, /alla battuta 3 entra il contralto|Alla battuta 3 entra il contralto/);
});

test("capitolo 2: Sicut cervus (Palestrina): tenore sol3 da solo a b. 1 in chiave di violino con l'8, soprano sol4 a b. 4, basso sol3 a b. 6 in chiave di basso", () => {
  const slug = "sicut-cervus-palestrina";
  const r = capitolo("rigo-e-chiavi").sezioni.find((s) => s.id === "tre-chiavi").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "T", battuta: 1 });
  assert.deepEqual(["S", "A", "T", "B"].map((v) => chiave(slug, v)), ["G2", "G2", "G2-1", "F4"]);
  const t1 = battuta(slug, "T", 1);
  assert.deepEqual(t1.map((n) => [`${n.nome}${n.ottava}`, n.sillaba]), [["sol3", "Si"]]);
  for (const v of ["S", "A", "B"]) assert.deepEqual(noteTra(slug, v, 1, 3), [], `${v} tace nelle battute 1-2`);
  assert.deepEqual(battuta(slug, "S", 4).map((n) => [`${n.nome}${n.ottava}`, n.sillaba]), [["sol4", "Si"]]);
  assert.deepEqual(battuta(slug, "B", 6).map((n) => [`${n.nome}${n.ottava}`, n.sillaba]), [["sol3", "Si"]]);
  // «lo stesso inizio di melodia»: le prime 6 note del soprano sono quelle del tenore un'ottava sopra
  const n = (v) => JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.find((p) => p.voce === v).note.slice(0, 6).map((x) => x[2]);
  assert.deepEqual(n("S"), n("T").map((m) => m + 12));
  assert.deepEqual(n("B"), n("T"), "il basso comincia con le stesse note del tenore");
});

test("capitolo 3: Resonet in laudibus (Gallus), soprano bb. 1-4 in 3/4: lunga-corta per tre battute, poi una nota di tre battiti", () => {
  const slug = "resonet-in-laudibus-gallus";
  const r = capitolo("pulsazione-e-metro").sezioni.find((s) => s.id === "brano-in-3").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 1 });
  const xml = leggi(`content/player/${slug}/score.musicxml`);
  assert.deepEqual([...xml.matchAll(/<time[^>]*>\s*<beats>(\d+)<\/beats>\s*<beat-type>(\d+)<\/beat-type>/g)].map((m) => `${m[1]}/${m[2]}`).filter((x, i, a) => a.indexOf(x) === i), ["3/4"]);
  assert.equal(armatura(slug), -1, "un bemolle in chiave, come nella figura");
  const doc = new new JSDOM("").window.DOMParser().parseFromString(xml, "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === "S");
  const misure = [...doc.querySelectorAll(`part[id="${sp.getAttribute("id")}"] > measure`)].slice(0, 4);
  const scritte = misure.map((m) => [...m.querySelectorAll(":scope > note")].map((n) => `${n.querySelector("step").textContent}${n.querySelector("octave").textContent}:${n.querySelector("type").textContent}${n.querySelector("dot") ? "." : ""}:${n.querySelector("lyric text")?.textContent ?? ""}`));
  // le stesse note della figura resonet-soprano (pipeline: teoria_figure.RESONET_SOPRANO_1_4)
  assert.deepEqual(scritte, [["C5:half:Re", "A4:quarter:so"], ["F4:half:net", "A4:quarter:in"], ["C5:half:lau", "D5:quarter:di"], ["C5:half.:bus"]]);
  // e nell'audio del player: in ogni battuta la prima nota dura il doppio della seconda; la quarta riempie la battuta
  for (const b of [1, 2, 3]) { const n = noteTra(slug, "S", b, b + 1); assert.equal(n.length, 2); assert.ok(Math.abs(n[0][1] - 2 * n[1][1]) < 5, `b. ${b}`); }
  assert.equal(noteTra(slug, "S", 4, 5).length, 1);
});

/** Le note SCRITTE di alcune battute di una parte, nella scrittura breve della pipeline (teoria_figure): «re5:16», «pausa:8»,
 * col punto «re5:4.», con «~» la legatura di valore, «(» e «)» quella di portamento, «^» la corona, «'» il segno di respiro
 * (capitolo 13); accanto la sillaba. */
function scritte(slug, voce, numeri) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  const DUR = { whole: "1", half: "2", quarter: "4", eighth: "8", "16th": "16" };
  const ALT = { 1: "#", "-1": "b" };
  return numeri.map((k) => [...doc.querySelectorAll(`part[id="${sp.getAttribute("id")}"] > measure[number="${k}"] > note`)].map((n) => {
    // una pausa di battuta intera senza <type> (measure="yes") si scrive come nelle figure: pausa:1
    const tipo = n.querySelector("type")?.textContent ?? (n.querySelector("rest")?.getAttribute("measure") === "yes" ? "whole" : undefined);
    const d = `${DUR[tipo]}${n.querySelector("dot") ? "." : ""}`;
    const tied = [...n.querySelectorAll("notations tied")].map((x) => x.getAttribute("type"));
    const slur = [...n.querySelectorAll("notations slur")].map((x) => x.getAttribute("type"));
    const corona = n.querySelector("notations fermata") ? "^" : "";
    const respiro = n.querySelector("notations breath-mark") ? "'" : "";
    if (n.querySelector("rest")) return `pausa:${d}${corona}`;
    const nome = `${NOMI[n.querySelector("step").textContent]}${ALT[n.querySelector("alter")?.textContent] || ""}${n.querySelector("octave").textContent}`;
    const sillaba = n.querySelector("lyric text")?.textContent;
    return `${slur.includes("start") ? "(" : ""}${nome}:${d}${tied.includes("start") ? "~" : ""}${corona}${respiro}${slur.includes("stop") ? ")" : ""}${sillaba ? `«${sillaba}»` : ""}`;
  }).join(" "));
}
/** Durata di un battito (semiminima) in ms alla battuta `k`, dal sync.json del player (battuta di 4/4 senza corone). */
const battito = (slug, k) => { const s = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute; const i = s.findIndex((b) => b.numero === String(k)); return (s[i + 1].t - s[i].t) * 1000 / 4; };

test("capitolo 4: Hallelujah (Handel), soprano bb. 19-20: tre pause (minima, semiminima, croma), poi «Hal-le» su due semicrome", () => {
  const slug = "hallelujah-handel";
  const r = capitolo("figure-e-pause").sezioni.find((s) => s.id === "hallelujah").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 19 });
  assert.equal(armatura(slug), 2, "due diesis in chiave, come nella figura");
  // le stesse note della figura hallelujah-soprano (pipeline: teoria_figure.HALLELUJAH_SOPRANO_19_20)
  assert.deepEqual(scritte(slug, "S", [19, 20]), [
    "pausa:2 pausa:4 pausa:8 re5:16«Hal» re5:16«le»",
    "re5:8«lu» re5:8«jah,» pausa:8 re5:16«Hal» re5:16«le» re5:8«lu» re5:8«jah,» pausa:8 re5:16«Hal» re5:16«le»",
  ]);
  // nell'audio del player: il soprano entra dopo tre battiti e mezzo; ogni semicroma dura la meta' di una croma
  const q = battito(slug, 19);
  const n = noteTra(slug, "S", 19, 21);
  const t19 = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute.find((b) => b.numero === "19").t * 1000;
  assert.ok(Math.abs(n[0][0] - t19 - 3.5 * q) < 5, "entrata dopo 3 battiti e mezzo");
  assert.deepEqual(n.map((x) => Math.round((x[1] / q) * 4)), [1, 1, 2, 2, 1, 1, 2, 2, 1, 1], "semicrome (1/4) e crome (2/4) in quarti di battito");
  assert.ok(n.every((x) => x[2] === 74), "tutto sul re5");
});

test("capitolo 5: Hallelujah, soprano b. 4: «Hal-» su una semiminima col punto, poi tre crome e una pausa", () => {
  const slug = "hallelujah-handel";
  const r = capitolo("punto-legatura-corona").sezioni.find((s) => s.id === "punto-hallelujah").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 4 });
  assert.deepEqual(scritte(slug, "S", [4]), ["re5:4.«Hal» la4:8«le» si4:8«lu» la4:8«jah,» pausa:4"]);
  const n = noteTra(slug, "S", 4, 5);
  assert.ok(n.slice(1).every((x) => Math.abs(n[0][1] - 3 * x[1]) < 5), "la nota col punto dura tre crome");
});

test("capitolo 5: Ave verum corpus (Mozart), soprano bb. 15-16: re legato (di valore) per cinque battiti, poi re-do# sotto la legatura di portamento", () => {
  const slug = "ave-verum-corpus-mozart";
  const r = capitolo("punto-legatura-corona").sezioni.find((s) => s.id === "ave-verum").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 15 });
  assert.equal(armatura(slug), 2);
  // le stesse note della figura ave-verum-cruce (pipeline: teoria_figure.AVE_VERUM_SOPRANO_15_16), sillabe comprese
  assert.deepEqual(scritte(slug, "S", [15, 16]), ["re5:1~«cru»", "(re5:4 do#5:4) si4:4«ce» la4:4«pro»"]);
  // nell'audio: UN solo re (la legatura di valore non ribatte) lungo cinque battiti, poi il do#
  const q = battito(slug, 16);
  const n = noteTra(slug, "S", 15, 17);
  assert.deepEqual(n.map((x) => x[2]), [74, 73, 71, 69]);
  assert.ok(Math.abs(n[0][1] - 5 * q) < 5, `re di cinque battiti (${n[0][1]} ms)`);
});

test("capitolo 5: Locus iste (Bruckner), b. 29: pausa di minima con la corona in tutte e quattro le voci; nel player il silenzio dura il doppio", () => {
  const slug = "locus-iste-bruckner";
  const r = capitolo("punto-legatura-corona").sezioni.find((s) => s.id === "corona-pausa").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 29 });
  // le stesse note della figura locus-iste-corona (pipeline: teoria_figure.LOCUS_ISTE_SOPRANO_28_29)
  assert.deepEqual(scritte(slug, "S", [28, 29]), ["fa4:4.«si» fa4:8«bi» mi4:2«lis»", "mi4:4«est.» re4:4 pausa:2^"]);
  for (const v of ["S", "A", "T", "B"]) assert.match(scritte(slug, v, [29])[0], /pausa:2\^$/, `${v}: l'ultima cosa della b. 29 e' la pausa coronata`);
  assert.match(scritte(slug, "S", [30])[0], /^do5:2\.«Lo» si4:4«cus»$/, "la ripresa: come la b. 1");
  assert.equal(scritte(slug, "S", [30])[0], scritte(slug, "S", [1])[0]);
  // nel player: dall'ultima nota della b. 29 alla b. 30 nessuna voce canta, per il doppio di una minima
  const sync = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute;
  const t30 = sync.find((b) => b.numero === "30").t * 1000;
  const fine = Math.max(...["S", "A", "T", "B"].flatMap((v) => noteTra(slug, v, 28, 30).map((x) => x[0] + x[1])));
  const minima = 2 * battito(slug, 30);
  const rapporto = (t30 - fine) / minima;
  assert.ok(rapporto > 1.8 && rapporto < 2.2, `silenzio ${Math.round(t30 - fine)} ms, minima ${Math.round(minima)} ms`);
  assert.match(r.testo, /dura il doppio/);
});

test("capitolo 9: Stille Nacht (Gruber), soprano bb. 2-3: dal re di «Nacht» al do di «Al-», una settima minore; il fa di «Stil-» e' una quinta sotto quel do", () => {
  const slug = "stille-nacht-gruber";
  const r = capitolo("intervalli-difficili").sezioni.find((s) => s.id === "stille-nacht").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 2 });
  assert.equal(armatura(slug), -2, "due bemolli in chiave, come nella figura");
  const xml = leggi(`content/player/${slug}/score.musicxml`);
  assert.match(xml, /<beats>6<\/beats>\s*<beat-type>8<\/beat-type>/);
  // le stesse note della figura stille-nacht-settima (pipeline: teoria_figure.STILLE_NACHT_SOPRANO_2_3, senza gli «*»)
  assert.deepEqual(scritte(slug, "S", [2, 3]), ["fa4:8.«hei» sol4:16«li» fa4:8«ge» re4:4.«Nacht.»", "do5:4«Al» do5:8«les» la4:4.«schläft,»"]);
  const n = noteTra(slug, "S", 2, 4).map((x) => x[2]);
  assert.deepEqual(n.slice(3, 5), [62, 72], "re4 -> do5 nell'audio del player");
  assert.equal(n[4] - n[3], 10, "dieci semitoni: settima minore");
  const prima = battuta(slug, "S", 1)[0];
  assert.deepEqual([`${prima.nome}${prima.ottava}`, prima.sillaba], ["fa4", "Stil"]);
  assert.equal(72 - 65, 7, "fa4-do5: quinta giusta");
  assert.match(r.testo, /settima minore di dieci semitoni/);
});

test("capitolo 9: O little town of Bethlehem (Redner), contralto bb. 15-16: sol, do# (diesis scritto, armatura col solo fa#), re: tritono che scende", () => {
  const slug = "o-little-town-of-bethlehem-redner";
  const r = capitolo("intervalli-difficili").sezioni.find((s) => s.id === "o-little-town").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "A", battuta: 15 });
  assert.equal(armatura(slug), 1, "un diesis in chiave: il fa");
  // le stesse note della figura o-little-town-tritono (pipeline: teoria_figure.O_LITTLE_TOWN_CONTRALTO_15_16)
  assert.deepEqual(scritte(slug, "A", [15, 16]), ["mi4:8«Are» fa#4:8 sol4:4«met» do#4:4«in» re4:4~«thee»", "re4:8 do4:8«to» si3:2.«night.»"]);
  const b15 = battuta(slug, "A", 15);
  assert.deepEqual(b15.filter((x) => x.nome === "do♯").map((x) => x.scritto), ["sharp"], "il diesis del do e' scritto accanto alla nota");
  assert.deepEqual(b15.filter((x) => x.nome === "fa♯").map((x) => x.scritto), [null], "il fa# viene dall'armatura");
  // nell'audio del player: sol4, do#4, re4 (un solo re: la legatura non ribatte), poi do4 e si3
  const n = noteTra(slug, "A", 15, 17).map((x) => x[2]);
  assert.deepEqual(n, [64, 66, 67, 61, 62, 60, 59]);
  assert.equal(n[2] - n[3], 6, "sei semitoni: tritono");
  assert.equal(n[2] - n[4], 5, "sol-re: quarta giusta, il ponte");
  assert.match(r.testo, /un tritono/);
});

test("capitolo 10: Stille Nacht, soprano bb. 3-4: due bemolli (si, mi), si bemolle maggiore; «ein-sam» su due si senza segno; il basso comincia e chiude sul si bemolle", () => {
  const slug = "stille-nacht-gruber";
  const r = capitolo("armatura-e-tonalita").sezioni.find((s) => s.id === "stille-nacht").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 3 });
  assert.equal(armatura(slug), -2);
  // le stesse note della figura stille-nacht-armatura (pipeline: teoria_figure.STILLE_NACHT_SOPRANO_3_4)
  assert.deepEqual(scritte(slug, "S", [3, 4]), ["do5:4«Al» do5:8«les» la4:4.«schläft,»", "sib4:4«ein» sib4:8«sam» fa4:4.«wacht»"]);
  assert.deepEqual(battuta(slug, "S", 4).filter((n) => n.nome === "si♭").map((n) => n.scritto), [null, null], "si bemolle per l'armatura, nessun segno");
  const basso = JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.find((p) => p.voce === "B").note;
  assert.deepEqual([basso[0][2] % 12, basso.at(-1)[2] % 12], [10, 10], "il basso comincia e chiude sul si bemolle");
  assert.deepEqual(battuta(slug, "B", 1).map((n) => n.sillaba)[0], "Stil");
  assert.match(r.testo, /si bemolle maggiore/);
});

test("capitolo 10: Lacrymosa (Mozart), un bemolle, re minore: basso da re (b. 3) a re (b. 30), do# scritto in tutte le voci, contralto b. 5 do#-re, accordo finale re maggiore", () => {
  const slug = "lacrymosa-from-requiem-mozart";
  const r = capitolo("armatura-e-tonalita").sezioni.find((s) => s.id === "lacrymosa").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "A", battuta: 5 });
  assert.equal(armatura(slug), -1, "un bemolle: fa maggiore o re minore");
  // le stesse note della figura lacrymosa-do-diesis (pipeline: teoria_figure.LACRYMOSA_CONTRALTO_5)
  assert.deepEqual(scritte(slug, "A", [5]), ["la3:8«qua» pausa:8 pausa:8 do#4:8«re» pausa:8 pausa:8 re4:8«sur» pausa:8 pausa:8 mi4:8«get» pausa:8 pausa:8"]);
  assert.deepEqual(battuta(slug, "A", 5).find((n) => n.nome === "do♯").scritto, "sharp");
  // il basso: prima nota re alla b. 3 («La-»), ultima re alla b. 30 («-men.»)
  assert.deepEqual(battuta(slug, "B", 1), []);
  assert.deepEqual(battuta(slug, "B", 3).map((n) => [`${n.nome}${n.ottava}`, n.sillaba])[0], ["re3", "La"]);
  assert.deepEqual(battuta(slug, "B", 30).map((n) => [`${n.nome}${n.ottava}`, n.sillaba]), [["re3", "men."]]);
  // il do# torna in tutte e quattro le voci (dall'audio del player: MIDI % 12 == 1)
  const parti = JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.filter((p) => p.tipo === "voce");
  for (const p of parti) assert.ok(p.note.some((n) => n[2] % 12 === 1), `${p.voce}: do#`);
  // accordo finale: re-fa#-la (re maggiore, terza piccarda), il fa# nel contralto
  const ultime = Object.fromEntries(parti.map((p) => [p.voce, p.note.at(-1)[2] % 12]));
  assert.deepEqual(ultime, { S: 2, A: 6, T: 9, B: 2 });
  assert.deepEqual(battuta(slug, "A", 30).map((n) => [n.nome, n.scritto]), [["fa♯", "sharp"]]);
  assert.match(r.testo, /terza piccarda/);
});

test("capitolo 10: l'Ave verum (Mozart) del capitolo 8: due diesis (fa, do), re maggiore, il basso chiude sul re", () => {
  const slug = "ave-verum-corpus-mozart";
  const c = capitolo("armatura-e-tonalita").sezioni.find((s) => s.id === "tonica");
  assert.equal(armatura(slug), 2);
  const basso = JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.find((p) => p.voce === "B").note;
  assert.equal(basso.at(-1)[2] % 12, 2, "re");
  assert.equal(battuta(slug, "T", 32).find((n) => n.nome === "do♯").scritto, null, "il do# del tenore alla b. 32 viene dall'armatura");
  assert.ok(c.paragrafi.some((p) => /Ave verum/.test(p) && /re maggiore/.test(p)));
  // il capitolo 8 lo dice allo stesso modo e rimanda al 10
  const d = capitolo("intervalli").sezioni.find((s) => s.id === "difficili");
  assert.match(d.repertorio.testo, /re maggiore, la cui armatura ha due diesis \(fa e do\)/);
  assert.equal(d.link?.href, "/teoria/armatura-e-tonalita/");
});

// --- Capitoli 11-13: metri, emiolia, cambi di metro, respiro, rallentando e corona --------------------------------------
/** Le indicazioni di tempo di una parte, battuta per battuta: [[numero, "6/8" | "C|" | "C" ...]] (solo dove cambiano). */
function metri(slug, voce) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  return [...doc.querySelectorAll(`part[id="${sp.getAttribute("id")}"] > measure`)].flatMap((m) => {
    const t = m.querySelector(":scope > attributes > time");
    if (!t) return [];
    const sym = t.getAttribute("symbol");
    const f = `${t.querySelector("beats").textContent}/${t.querySelector("beat-type").textContent}`;
    return [[Number(m.getAttribute("number")), sym === "cut" ? "C|" : sym === "common" ? "C" : f]];
  });
}
/** Durate (ms) delle battute nel player, dal sync.json: {numero: ms}. */
const durateBattute = (slug) => { const s = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute; return Object.fromEntries(s.slice(0, -1).map((b, i) => [b.numero, (s[i + 1].t - b.t) * 1000])); };
/** Toglie le sillabe: la scrittura della figura della pipeline. */
const senzaSillabe = (righe) => righe.map((r) => r.replace(/«[^»]*»/g, ""));

test("capitolo 11: What Child Is This (Stainer), soprano bb. 1-2 in 6/8: due battiti da tre crome, «What child» corto-lungo", () => {
  const slug = "what-child-is-this-stainer";
  const r = capitolo("metri-composti-e-tempo-tagliato").sezioni.find((s) => s.id === "what-child").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 1 });
  assert.deepEqual(metri(slug, "S")[0], [1, "6/8"]);
  assert.equal(armatura(slug), 1, "un diesis, come nella figura");
  // le stesse note della figura what-child-sei-otto (pipeline: teoria_figure.WHAT_CHILD_SOPRANO_1_2)
  assert.deepEqual(scritte(slug, "S", [1, 2]), ["mi4:8«What» sol4:4«child» la4:8«is» si4:8.«this» do5:16", "si4:8«who,» la4:4«laid» fa#4:8«to» re4:8.«rest» mi4:16"]);
  // nel player: ogni battuta dura tre semiminime e i due battiti si dividono le note a meta' (croma+semiminima | croma, croma col punto, semicroma)
  const n = noteTra(slug, "S", 1, 2);
  const croma = n[0][1];
  assert.deepEqual(n.map((x) => Math.round((x[1] / croma) * 4) / 4), [1, 2, 1, 1.5, 0.5]);
  assert.match(r.testo, /Due battiti per battuta, non sei/);
});

test("capitolo 11: Can she excuse my wrongs (Dowland), soprano bb. 1-4 in 3/2: tre minime, poi una semibreve col punto", () => {
  const slug = "can-she-excuse-my-wrongs-dowland";
  const r = capitolo("metri-composti-e-tempo-tagliato").sezioni.find((s) => s.id === "dowland").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 1 });
  assert.deepEqual(metri(slug, "S")[0], [1, "3/2"]);
  assert.doesNotMatch(leggi(`content/player/${slug}/score.musicxml`), /<fifths>\s*-?[1-9]/, "nessuna alterazione in chiave");
  assert.deepEqual(scritte(slug, "S", [1, 2, 3, 4]), ["re4:2«Can» la4:2«she» re5:2«ex»", "do5:2.«cuse» si4:4«my» la4:2«wrongs»", "la4:2«with» sol4:2«vir» fa4:2«tues»", "mi4:1.«cloak?»"]);
  // nel player la b. 4 e' una nota sola lunga come la battuta, tre volte una minima della b. 1
  const b1 = noteTra(slug, "S", 1, 2), b4 = noteTra(slug, "S", 4, 5);
  assert.equal(b1.length, 3) ; assert.equal(b4.length, 1);
  assert.ok(Math.abs(b4[0][1] - 3 * b1[0][1]) < 15, `${b4[0][1]} contro ${b1[0][1]}`);
});

test("capitolo 11: Os justi (Bruckner), primo soprano bb. 1-4 in tempo tagliato; la Lacrymosa del capitolo 10 e' in 12/8", () => {
  const slug = "os-justi-bruckner";
  const r = capitolo("metri-composti-e-tempo-tagliato").sezioni.find((s) => s.id === "os-justi").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S1", battuta: 1 });
  assert.deepEqual(metri(slug, "S1")[0], [1, "C|"]);
  assert.deepEqual(scritte(slug, "S1", [1, 2, 3, 4]), ["pausa:2 la4:2«Os»", "la4:2«jus» la4:2«ti»", "pausa:2 la4:4«me» la4:4«di»", "re5:4.«ta» re5:8«bi» re5:2«tur»"]);
  // «attacca Os sul secondo battito»: nel player la prima nota arriva a meta' della battuta 1
  const d = durateBattute(slug)["1"];
  const t1 = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute.find((b) => b.numero === "1").t * 1000;
  assert.ok(Math.abs(noteTra(slug, "S1", 1, 2)[0][0] - t1 - d / 2) < 15);
  assert.deepEqual([...new Set(metri("lacrymosa-from-requiem-mozart", "S").map((x) => x[1]))], ["12/8"]);
});

/** Il ritmo di una battuta in semiminime: "fa4:2 mi4:4~" -> [2, 1]. */
const ritmoDi = (riga) => riga.replace(/«[^»]*»/g, "").split(" ").filter(Boolean).map((t) => { const m = /:(\d+)(\.?)/.exec(t); return (4 / Number(m[1])) * (m[2] ? 1.5 : 1); });

test("capitolo 12: Guerrero, Los Reyes siguen la estrella bb. 93-97: emiolia alle bb. 94-95 in TUTTE le voci (IV-V-I nel basso)", () => {
  const slug = "los-reyes-siguen-la-estrella-guerrero";
  const r = capitolo("emiolia-e-cambi-di-metro").sezioni.find((s) => s.id === "guerrero").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 93 });
  assert.deepEqual([...new Set(metri(slug, "S").map((x) => x[1]))], ["3/4"]);
  assert.equal(armatura(slug), -1);
  // le stesse note della figura guerrero-emiolia (teoria_figure.GUERRERO_93_97, soprano e basso)
  assert.deepEqual(senzaSillabe(scritte(slug, "S", [93, 94, 95, 96, 97])), ["sib4:4 la4:2", "fa4:2 mi4:4~", "mi4:4 fa4:2~", "fa4:2.~", "fa4:2."]);
  assert.deepEqual(senzaSillabe(scritte(slug, "B", [93, 94, 95, 96, 97])), ["sol3:4 fa3:2", "sib2:2 do3:4~", "do3:4 fa3:2~", "fa3:2.~", "fa3:2."]);
  for (const v of ["S", "A", "T", "B"]) {
    const [b94, b95] = scritte(slug, v, [94, 95]);
    // 94-95: minima, minima legata a cavallo della stanghetta, minima (2 | 1~1 | 2)
    assert.deepEqual([...ritmoDi(b94), ...ritmoDi(b95)], [2, 1, 1, 2], `${v}: ${b94} | ${b95}`);
    assert.match(b94, /~/, `${v}: la seconda minima e' legata`);
  }
  assert.deepEqual(ritmoDi(scritte(slug, "S", [93])[0]), [1, 2], "la b. 93 e' un 3/4 normale (non un'emiolia)");
});

test("capitolo 12: Tallis, O Lord in thee bb. 1-2 (3/2): b. 1 tutti 1+2+1+2; dalla b. 2 S 1+2+1+2 contro A, T, B 1+1+2+2", () => {
  const slug = "o-lord-in-thee-is-all-my-trust-tallis";
  const r = capitolo("emiolia-e-cambi-di-metro").sezioni.find((s) => s.id === "tallis").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 1 });
  assert.deepEqual([...new Set(metri(slug, "S").map((x) => x[1]))], ["3/2"]);
  assert.equal(armatura(slug), -2);
  assert.deepEqual(scritte(slug, "S", [1, 2]), ["sol4:4«O» sol4:2«Lord,» la4:4«in» sol4:2«Thee»", "fa4:4«is» sol4:2«all» fa#4:4«my» sol4:2«trust.»"]);
  assert.deepEqual(senzaSillabe(scritte(slug, "B", [1, 2])), ["sol3:4 sol3:2 fa3:4 sol3:2", "re3:4 sol3:4 re3:2 sol3:2"]);
  for (const v of ["S", "A", "T", "B"]) assert.deepEqual(ritmoDi(scritte(slug, v, [1])[0]), [1, 2, 1, 2], `${v} b. 1`);
  // l'incastro delle battute nominate nel testo: S in due gruppi da tre, A T B in tre minime nella seconda meta'
  for (const k of [2, 4, 6, 8, 12, 16]) {
    assert.deepEqual(ritmoDi(scritte(slug, "S", [k])[0]), [1, 2, 1, 2], `S b. ${k}`);
    for (const v of ["A", "T", "B"]) assert.deepEqual(ritmoDi(scritte(slug, v, [k])[0]), [1, 1, 2, 2], `${v} b. ${k}`);
  }
  assert.match(r.testo, /battute 4, 6, 8, 12 e 16\./);
});

test("capitolo 12: Victoria, Duo Seraphim: 3/2 dalla b. 48 alla 51, 2/2 alla 52; nel player la minima resta la stessa", () => {
  const slug = "duo-seraphim-victoria";
  const r = capitolo("emiolia-e-cambi-di-metro").sezioni.find((s) => s.id === "cambi-di-metro").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S1", battuta: 48 });
  const m = Object.fromEntries(metri(slug, "S1"));
  assert.equal(m[1], "2/2"); assert.equal(m[48], "3/2"); assert.equal(m[52], "2/2");
  assert.deepEqual(Object.entries(m).filter(([k]) => Number(k) !== 48).map(([, x]) => x), ["2/2", "2/2", "2/2"], "fuori dalle bb. 48-51 sempre 2/2 (la b. 6 lo ripete)");
  assert.equal(armatura(slug), -1);
  // le stesse note della figura victoria-tres (teoria_figure.VICTORIA_S1_48_52)
  const b = scritte(slug, "S1", [48, 49, 50, 51, 52]);
  assert.deepEqual(senzaSillabe(b), ["fa4:2 la4:2 sol4:2", "fa4:2. re4:4 mi4:2", "fa4:2 do5:2 do5:2", "la4:2. sib4:4 sol4:2", "la4:1"]);
  assert.equal(b.join(" ").match(/«[^»]*»/g).join(" "), "«ctus:» «et» «hi» «tres» «u» «num» «sunt,» «et» «hi» «tres» «u» «num» «sunt.»");
  const d = durateBattute(slug);
  for (const k of [48, 49, 50, 51]) assert.ok(Math.abs(d[k] / d[47] - 1.5) < 0.02, `b. ${k}: ${d[k]} contro ${d[47]}`);
  assert.ok(Math.abs(d[52] / d[47] - 1) < 0.02);
});

/** Le parole sopra il rigo (direction/words) di una parte: [[numero, "rall."], ...]. */
function parole(slug, voce) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  return [...doc.querySelectorAll(`part[id="${sp.getAttribute("id")}"] > measure`)].flatMap((m) =>
    [...m.querySelectorAll("direction words")].map((w) => w.textContent.trim()).filter(Boolean).map((w) => [Number(m.getAttribute("number")), w]));
}

test("capitolo 13: Stainer, God so loved the world: «Andante ma non lento» in testa, dim. b. 65, rall. b. 66, corona su «life» b. 67", () => {
  const slug = "god-so-loved-the-world-stainer";
  const c = capitolo("andamento-e-agogica");
  const r1 = c.sezioni.find((s) => s.id === "metronomo").repertorio, r2 = c.sezioni.find((s) => s.id === "corona").repertorio;
  assert.deepEqual([r1.brano, r1.voce, r1.battuta, r2.brano, r2.voce, r2.battuta], [slug, "S", 65, slug, "S", 67]);
  const w = parole(slug, "S");
  assert.ok(w.some(([k, x]) => k <= 2 && x === "Andante ma non lento"), "in testa al brano");
  assert.ok(w.some(([k, x]) => k === 65 && x === "dim.") && w.some(([k, x]) => k === 66 && x === "rall."));
  assert.deepEqual([...new Set(metri(slug, "S").map((x) => x[1]))], ["3/4"]);
  assert.equal(armatura(slug), 2);
  // le stesse note della figura stainer-corona (teoria_figure.STAINER_SOPRANO_65_67): la corona sul la di «life»
  assert.deepEqual(scritte(slug, "S", [65, 66, 67]), ["(do#5:2.«last»", "re5:2) si4:4«ing»", "la4:2.^«life.»"]);
  // nel player la b. 67 (corona) dura una volta e mezza; la b. 66 (rall.) no: il rallentando lo fa il coro
  const d = durateBattute(slug);
  assert.ok(Math.abs(d[67] / d[64] - 1.5) < 0.02, `${d[67]} contro ${d[64]}`);
  assert.ok(Math.abs(d[66] / d[64] - 1) < 0.02 && Math.abs(d[65] / d[64] - 1) < 0.02);
  assert.match(r2.testo, /una volta e mezza/);
});

test("capitolo 13: Lasso, Surrexit pastor bonus S1: «meno vivo» b. 32, «a tempo» b. 39, «rit.» b. 64; nel player il tempo non cambia", () => {
  const slug = "surrexit-pastor-bonus-lasso";
  const r = capitolo("andamento-e-agogica").sezioni.find((s) => s.id === "ritardando").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S1", battuta: 32 });
  assert.deepEqual(parole(slug, "S1"), [[32, "meno vivo"], [39, "a tempo"], [64, "rit."]]);
  const d = Object.entries(durateBattute(slug)).filter(([k]) => [31, 32, 35, 38, 39, 63, 64].includes(Number(k))).map(([, ms]) => ms);
  assert.ok(Math.max(...d) - Math.min(...d) < 15, `battute del player: ${d.join(", ")} ms`);
  assert.match(r.testo, /tiene il tempo regolare/);
});

test("capitolo 13: Mozart, Ave verum soprano bb. 3-6: respiri dopo «a-ve» (b. 4) e «cor-pus» (b. 6); il sol della b. 4 col bequadro", () => {
  const slug = "ave-verum-corpus-mozart";
  const r = capitolo("andamento-e-agogica").sezioni.find((s) => s.id === "ave-verum").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 4 });
  // le stesse note della figura ave-verum-respiri (teoria_figure.AVE_VERUM_SOPRANO_3_6)
  assert.deepEqual(scritte(slug, "S", [3, 4, 5, 6]), ["la4:2«A» (re5:4«ve,» fa#4:4)", "(la4:4«a» sol#4:4) sol4:2'«ve»", "(sol4:4«ve» si4:4) (la4:4«rum» sol4:4)", "sol4:4«cor» fa#4:4 fa#4:2'«pus»"]);
  assert.equal(armatura(slug), 2);
  // il bequadro e' scritto nell'edizione (accidental natural), non solo dedotto
  assert.match(leggi(`content/player/${slug}/score.musicxml`), /<accidental>natural<\/accidental>/);
  // «Maestoso» nell'XML non e' di Mozart: il capitolo non lo nomina
  assert.doesNotMatch(JSON.stringify(capitolo("andamento-e-agogica")), /Maestoso/);
});

test("capitolo 13: gli andamenti delle clip hanno il nome che lo strumento di allenamento mostra a quel numero", async () => {
  const { nomeAndamento } = await import("../src/assets/js/gioco/strumento-lib.js");
  const c = capitolo("andamento-e-agogica");
  for (const cl of c.sezioni.find((s) => s.id === "ascolta").clip) {
    const [, nome, bpm] = /^(\w+): (\d+) battiti al minuto\.$/.exec(cl.didascalia);
    assert.equal(nomeAndamento(Number(bpm)), nome, cl.didascalia);
    assert.equal(cl.id, `andamento-${nome.toLowerCase()}`);
  }
  assert.equal(nomeAndamento(66), "Adagio", "il link «Apri il metronomo a 66» apre un Adagio");
});

// --- Capitoli 14 «Accordi e triadi» e 15 «Cadenze»: gli accordi verificati voce per voce ------------------------------
const PC = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
/** Classe di altezza (0-11) di una nota scritta «fa#4», «sib3». */
const pcDi = (n) => { const m = /^(do|re|mi|fa|sol|la|si)(#|b)?\d$/.exec(n); return (PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12; };
const NOMI_PC = ["do", "do#", "re", "mib", "mi", "fa", "fa#", "sol", "lab", "la", "sib", "si"];
/** Che triade formano queste note: "sol minore", "re maggiore"... o null (stessa regola di teoria_figure.triade). */
function triade(note) {
  const pc = [...new Set(note.map(pcDi))];
  if (pc.length !== 3) return null;
  for (const r of pc) {
    const forma = pc.map((x) => (x - r + 12) % 12).sort((a, b) => a - b).join(",");
    const tipo = { "0,4,7": "maggiore", "0,3,7": "minore", "0,3,6": "diminuita" }[forma];
    if (tipo) return `${NOMI_PC[r]} ${tipo}`;
  }
  return null;
}
/** Le note scritte di una battuta, voce per voce: {S: "fa4:4 mi4:2", ...} senza sillabe. */
const satb = (slug, k) => Object.fromEntries(["S", "A", "T", "B"].map((v) => [v, senzaSillabe(scritte(slug, v, [k]))[0]]));
/** L'ultima nota (nome) di ogni voce in una battuta. */
const ultime = (slug, k) => Object.fromEntries(Object.entries(satb(slug, k)).map(([v, r]) => [v, r.split(" ").filter((t) => !t.startsWith("pausa")).at(-1).split(":")[0].replace(/[()]/g, "")]));
/** Le prime note di ogni voce in una battuta. */
const prime = (slug, k) => Object.fromEntries(Object.entries(satb(slug, k)).map(([v, r]) => [v, r.split(" ")[0].split(":")[0].replace(/[()]/g, "")]));
/** Note MIDI che suonano nel player (note.json) all'istante della battuta k + `dopo` ms, voce per voce. */
function suonanoNelPlayer(slug, k, dopo = 50) {
  const sync = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute;
  const t = sync.find((b) => b.numero === String(k)).t * 1000 + dopo;
  const parti = JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.filter((p) => ["S", "A", "T", "B"].includes(p.voce));
  return Object.fromEntries(parti.map((p) => [p.voce, p.note.filter((n) => n[0] <= t && n[0] + n[1] > t).map((n) => n[2]).sort((a, b) => a - b)]));
}

test("capitolo 14: The First Nowell b. 24, l'ultimo accordo do maggiore: S mi (terza), A e B do, T sol", () => {
  const slug = "the-first-nowell-stainer";
  const r = capitolo("accordi-e-triadi").sezioni.find((s) => s.id === "first-nowell").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 24 });
  // le stesse note della figura first-nowell-finale (teoria_figure.FIRST_NOWELL_SATB_24)
  assert.deepEqual(satb(slug, 24), { S: "fa4:4 mi4:2", A: "re4:4 do4:2", T: "sol3:4 sol3:2", B: "sol2:4 do3:2" });
  assert.deepEqual(scritte(slug, "S", [24])[0].match(/«[^»]*»/g), ["«ra»", "«el.»"]);
  const fin = ultime(slug, 24);
  assert.equal(triade(Object.values(fin)), "do maggiore");
  assert.deepEqual(fin, { S: "mi4", A: "do4", T: "sol3", B: "do3" });
  assert.equal(triade(Object.values(prime(slug, 24))), null, "sol, re, fa (e sol): dominante con la settima, non una triade");
  // e nel player: l'ultimo accordo e' do3, sol3, do4, mi4
  const ultimo = JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.filter((p) => p.tipo === "voce");
  assert.deepEqual(Object.fromEntries(ultimo.map((p) => [p.voce, p.note.at(-1)[2]])), { S: 64, A: 60, T: 55, B: 48 });
});

test("capitolo 14: Lacrymosa bb. 29-30 «A-men»: sol minore (T sib, terza) poi re maggiore (A fa#), il soprano tiene il re", () => {
  const slug = "lacrymosa-from-requiem-mozart";
  const r = capitolo("accordi-e-triadi").sezioni.find((s) => s.id === "lacrymosa").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "T", battuta: 29 });
  assert.equal(armatura(slug), -1);
  // le stesse note della figura lacrymosa-amen (teoria_figure.LACRYMOSA_SATB_29_30)
  assert.deepEqual(satb(slug, 29), { S: "re5:1.", A: "sol4:1.", T: "sib3:1.", B: "sol3:1." });
  assert.deepEqual(satb(slug, 30), { S: "re5:1.^", A: "fa#4:1.^", T: "la3:1.^", B: "re3:1.^" });
  assert.equal(triade(Object.values(prime(slug, 29))), "sol minore");
  assert.equal(triade(Object.values(prime(slug, 30))), "re maggiore");
  assert.deepEqual(scritte(slug, "T", [29, 30]).map((x) => x.match(/«([^»]*)»/)[1]), ["A", "men."]);
  // nel player: le stesse altezze
  assert.deepEqual(suonanoNelPlayer(slug, 29), { S: [74], A: [67], T: [58], B: [55] });
  assert.deepEqual(suonanoNelPlayer(slug, 30), { S: [74], A: [66], T: [57], B: [50] });
  assert.match(r.testo, /prima era la quinta dell'accordo, ora è la fondamentale/);
});

test("capitolo 15: Locus iste bb. 47-48: sol maggiore -> do maggiore, basso sol2 -> do3, contralto si -> do, soprano re -> mi", () => {
  const slug = "locus-iste-bruckner";
  const r = capitolo("cadenze").sezioni.find((s) => s.id === "locus-iste").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "A", battuta: 47 });
  assert.doesNotMatch(leggi(`content/player/${slug}/score.musicxml`), /<fifths>s*-?[1-9]/, "do maggiore: nessuna alterazione in chiave");
  // le stesse note della figura locus-iste-cadenza (teoria_figure.LOCUS_ISTE_SATB_47_48)
  // il re del soprano e il si del contralto continuano la b. 46 (legatura di valore / di portamento da «fa-»): la figura parte dalla 47
  assert.deepEqual(satb(slug, 47), { S: "re4:2 re4:2", A: "si3:2) si3:2", T: "sol3:2 sol3:2", B: "sol2:2 sol2:2" });
  assert.deepEqual(satb(slug, 46), { S: "re4:1~", A: "(do4:1", T: "sol3:1~", B: "sol2:1~" });
  assert.deepEqual(satb(slug, 48), { S: "mi4:2. pausa:4", A: "do4:2. pausa:4", T: "sol3:2. pausa:4", B: "do3:2. pausa:4" });
  assert.equal(triade(Object.values(prime(slug, 47))), "sol maggiore");
  assert.equal(triade(Object.values(prime(slug, 48))), "do maggiore");
  assert.deepEqual(scritte(slug, "S", [47, 48]).join(" ").match(/«[^»]*»/g), ["«ctus»", "«est.»"]);
  // e' la fine del brano, e nel player le stesse altezze
  const battute = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute.map((b) => b.numero);
  assert.equal(battute.filter((n) => /^\d+$/.test(n)).map(Number).reduce((a, b) => Math.max(a, b)), 48);
  assert.deepEqual(suonanoNelPlayer(slug, 47, 300), { S: [62], A: [59], T: [55], B: [43] });
  assert.deepEqual(suonanoNelPlayer(slug, 48), { S: [64], A: [60], T: [55], B: [48] });
  assert.match(r.testo, /autentica ma non perfetta/);
});

test("capitolo 15: Locus iste bb. 11-12: la frase si ferma su sol maggiore (S si3, A sol3, T re3, B sol2), poi il basso da solo", () => {
  const slug = "locus-iste-bruckner";
  const r = capitolo("cadenze").sezioni.find((s) => s.id === "locus-iste-semicadenza").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "B", battuta: 11 });
  // le stesse note della figura locus-iste-semicadenza (teoria_figure.LOCUS_ISTE_SATB_11_12)
  assert.deepEqual(satb(slug, 11), { S: "re4:2. do4:4", A: "si3:2 sol3:2", T: "fa3:2 mi3:2", B: "sol2:2 sol2:2" });
  assert.deepEqual(satb(slug, 12), { S: "si3:4 pausa:2.", A: "sol3:4 pausa:2.", T: "re3:4 pausa:2.", B: "sol2:4 sol2:4 sol2:4 la2:4" });
  assert.equal(triade(Object.values(prime(slug, 12))), "sol maggiore");
  assert.equal(triade(Object.values(prime(slug, 11))), null, "sol, fa, si, re: dominante con la settima");
  assert.deepEqual(scritte(slug, "B", [12])[0].match(/«([^»]*)»/g), ["«est»", "«in»", "«ae»", "«sti»"]);
  assert.deepEqual(scritte(slug, "S", [12])[0].match(/«([^»]*)»/g), ["«est»"]);
  assert.deepEqual(suonanoNelPlayer(slug, 12), { S: [59], A: [55], T: [50], B: [43] });
});

test("capitolo 15: We Three Kings bb. 65-66 «A-men»: do maggiore -> sol maggiore (plagale), il soprano tiene il sol, i bassi si dividono", () => {
  const slug = "we-three-kings-of-orient-are-hopkins";
  const r = capitolo("cadenze").sezioni.find((s) => s.id === "we-three-kings").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "B", battuta: 65 });
  assert.equal(armatura(slug), 1);
  assert.deepEqual([...new Set(metri(slug, "S").map((x) => x[1]))], ["3/8"]);
  // le stesse note della figura we-three-kings-amen (teoria_figure.WE_THREE_KINGS_SATB_65_66); scritte() esclude gli accordi:
  // qui il sol3 dei bassi divisi compare come una nota in piu' della battuta
  assert.deepEqual(satb(slug, 65), { S: "sol4:4.", A: "mi4:4.", T: "do4:4.", B: "do3:4." });
  // i bassi divisi: sol2 e sol3 sullo stesso gambo (nella figura «sol2+sol3:4.»)
  assert.deepEqual(satb(slug, 66), { S: "sol4:4.", A: "re4:4.", T: "si3:4.", B: "sol2:4. sol3:4." });
  assert.ok(leggi(`content/player/${slug}/score.musicxml`).includes("<chord"), "l'accordo dei bassi e' scritto come accordo");
  assert.equal(triade(Object.values(prime(slug, 65))), "do maggiore");
  assert.equal(triade(Object.values(prime(slug, 66))), "sol maggiore");
  assert.deepEqual(scritte(slug, "S", [65, 66]).join(" ").match(/«[^»]*»/g), ["«A»", "«men.»"]);
  // l'ultima battuta del brano; nel player i bassi cantano sol2 e sol3 insieme
  assert.deepEqual(suonanoNelPlayer(slug, 65), { S: [67], A: [64], T: [60], B: [48] });
  assert.deepEqual(suonanoNelPlayer(slug, 66), { S: [67], A: [62], T: [59], B: [43, 55] });
  const fine = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute.map((b) => Number(b.numero)).filter(Number.isFinite);
  assert.equal(Math.max(...fine), 66);
});

test("capitolo 15: l'«Amen» della Lacrymosa citato come plagale: sol minore (quarto grado di re minore) -> re maggiore, basso sol -> re", () => {
  const slug = "lacrymosa-from-requiem-mozart";
  assert.match(capitolo("cadenze").sezioni.find((s) => s.id === "plagale").paragrafi.join(" "), /Lacrymosa/);
  const [a, b] = [prime(slug, 29), prime(slug, 30)];
  assert.equal(triade(Object.values(a)), "sol minore");
  assert.equal(triade(Object.values(b)), "re maggiore");
  assert.equal((pcDi(a.B) - pcDi(b.B) + 12) % 12, 5, "dal sol al re: il basso scende di una quarta");
});

// --- Capitolo 16 «Modulazione»: l'alterazione che torna e la cadenza sulla tonica nuova, voce per voce ------------------
const AVE_VERUM = "ave-verum-corpus-mozart";
/** Battute (numeri) in cui una voce canta una certa nota («sol♯», «si♭»), tra `da` e `a` inclusi (pause escluse). */
const battuteCon = (slug, voce, nome, da, a) =>
  Array.from({ length: a - da + 1 }, (_, i) => da + i).filter((k) => battuta(slug, voce, k).some((n) => n.nome === nome));

test("capitolo 16: Ave verum (Mozart), re maggiore; il sol# arriva al soprano a b. 12 e torna (S 12, 13, 17; A 13, 14, 15); a b. 4 e' di passaggio", () => {
  const r = capitolo("modulazione").sezioni.find((s) => s.id === "ave-verum-sol-diesis").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: AVE_VERUM, voce: "S", battuta: 12 });
  assert.equal(armatura(AVE_VERUM), 2, "fa# e do# in chiave: re maggiore, il sol e' naturale");
  assert.deepEqual([...new Set(metri(AVE_VERUM, "S").map((x) => x[1]))], ["C"]);
  // le stesse note della figura ave-verum-sol-diesis (teoria_figure.AVE_VERUM_SOPRANO_12_13)
  assert.deepEqual(senzaSillabe(scritte(AVE_VERUM, "S", [12, 13])), ["(la4:4 sol#4:4) sol#4:2'", "(mi4:4 sol#4:2) si4:4"]);
  assert.deepEqual(scritte(AVE_VERUM, "S", [12]).join(" ").match(/«[^»]*»/g), ["«pas»", "«sum»"]);
  assert.deepEqual(battuteCon(AVE_VERUM, "S", "sol♯", 10, 18), [12, 13, 17]);
  assert.deepEqual(battuteCon(AVE_VERUM, "A", "sol♯", 10, 18), [13, 14, 15]);
  // b. 4: un sol# isolato seguito subito dal sol naturale, e nessun altro sol# prima della b. 12
  assert.deepEqual(senzaSillabe(scritte(AVE_VERUM, "S", [4])), ["(la4:4 sol#4:4) sol4:2'"], "come la figura del capitolo 13 (AVE_VERUM_SOPRANO_3_6)");
  assert.deepEqual(battuteCon(AVE_VERUM, "S", "sol♯", 3, 11), [4]);
  // nel player: la, sol#, sol# (69, 68, 68) e mi, sol#, si (64, 68, 71)
  assert.deepEqual(noteTra(AVE_VERUM, "S", 12, 14).map((n) => n[2]), [69, 68, 68, 64, 68, 71]);
  assert.match(r.testo, /un sol♯ di passaggio/);
});

test("capitolo 16: Ave verum bb. 17-18 «(pro) ho-mi-ne»: mi maggiore -> la maggiore, B mi3 -> la2, S sol#4 -> la4; poi il coro tace 3 battute", () => {
  const r = capitolo("modulazione").sezioni.find((s) => s.id === "ave-verum-cadenza").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: AVE_VERUM, voce: "B", battuta: 17 });
  // le stesse note della figura ave-verum-cadenza-la (teoria_figure.AVE_VERUM_SATB_17_18)
  assert.deepEqual(satb(AVE_VERUM, 17), { S: "la4:2 sol#4:4 sol#4:4", A: "mi4:2. mi4:4", T: "si3:2. si3:4", B: "mi3:2. mi3:4" });
  assert.deepEqual(satb(AVE_VERUM, 18), { S: "la4:1", A: "mi4:1", T: "do#4:1", B: "la2:1" });
  assert.equal(triade(Object.values(ultime(AVE_VERUM, 17))), "mi maggiore");
  assert.equal(triade(Object.values(prime(AVE_VERUM, 18))), "la maggiore");
  assert.equal((pcDi("mi3") - pcDi("la2") + 12) % 12, 7, "il basso scende di una quinta (mi3 -> la2)");
  assert.deepEqual(scritte(AVE_VERUM, "S", [17, 18]).join(" ").match(/«[^»]*»/g), ["«ho»", "«mi»", "«ne.»"]);
  for (const v of ["S", "A", "T", "B"]) {
    assert.deepEqual([19, 20, 21].flatMap((k) => battuta(AVE_VERUM, v, k)), [], `${v} tace nelle battute 19-21`);
    assert.deepEqual(noteTra(AVE_VERUM, v, 19, 22), [], `${v}: nel player niente note nelle battute 19-21`);
  }
  assert.deepEqual(suonanoNelPlayer(AVE_VERUM, 18), { S: [69], A: [64], T: [61], B: [45] });
  assert.deepEqual(suonanoNelPlayer(AVE_VERUM, 17), { S: [69], A: [64], T: [59], B: [52] });
});

test("capitolo 16: Ave verum bb. 23-25: primo sib del soprano, T do# -> do; b. 25 do-mi-sol-sib poi B do3 -> fa3, A mi4 -> fa4; finale su re", () => {
  const r = capitolo("modulazione").sezioni.find((s) => s.id === "ave-verum-fa").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: AVE_VERUM, voce: "T", battuta: 23 });
  assert.deepEqual(senzaSillabe(scritte(AVE_VERUM, "T", [23])), ["do#4:2 (do#4:4 do4:4)"]);
  assert.deepEqual(scritte(AVE_VERUM, "T", [23]).join(" ").match(/«[^»]*»/g), ["«la»", "«tus»"]);
  assert.deepEqual(battuteCon(AVE_VERUM, "S", "si♭", 3, 23), [23], "il primo si bemolle del soprano e' alla b. 23 (entra alla 3)");
  // le stesse note della figura ave-verum-cadenza-fa (teoria_figure.AVE_VERUM_SATB_24_25)
  assert.deepEqual(satb(AVE_VERUM, 24), { S: "(sib4:4 re5:4) (do5:4 sib4:4)", A: "mi4:2. mi4:4", T: "(do4:4 sib3:4) (la3:4 sol3:4)", B: "do3:2. do3:4" });
  assert.deepEqual(satb(AVE_VERUM, 25), { S: "(sib4:4 la4:4) la4:2'", A: "(mi4:4 fa4:4) fa4:2'", T: "(sol3:4 la3:4) la3:2'", B: "do3:4 fa3:4 fa3:2'" });
  assert.deepEqual([...new Set(Object.values(prime(AVE_VERUM, 25)).map(pcDi))].sort((a, b) => a - b), [0, 4, 7, 10], "do, mi, sol, sib");
  assert.deepEqual([...new Set(Object.values(ultime(AVE_VERUM, 25)).map(pcDi))].sort((a, b) => a - b), [5, 9], "fa e la");
  assert.deepEqual(suonanoNelPlayer(AVE_VERUM, 25), { S: [70], A: [64], T: [55], B: [48] });
  // «Esto nobis» (b. 30): torna il fa# al soprano; il brano finisce su re in tutte le voci
  assert.deepEqual(scritte(AVE_VERUM, "S", [30]), ["fa#4:2.«Es» fa#4:4«to»"]);
  const parti = JSON.parse(leggi(`content/player/${AVE_VERUM}/note.json`)).parti.filter((p) => p.tipo === "voce");
  assert.deepEqual(Object.fromEntries(parti.map((p) => [p.voce, p.note.at(-1)[2]])), { S: 62, A: 62, T: 54, B: 50 });
  assert.match(r.testo, /primo si♭ del brano/);
});

test("capitolo 16: le figure sintetiche dicono quello che il testo racconta (stessa scrittura della pipeline)", () => {
  // la frase che va in sol (teoria_figure.VA_IN_SOL): il contralto canta il fa# nella seconda e nella terza battuta
  const clip = JSON.parse(leggi("content/teoria/clip/modulazione.json")).clip;
  const alto = clip["va-in-sol-contralto"].note.filter((n) => n[3] === Math.max(...clip["va-in-sol-contralto"].note.map((x) => x[3] ?? 0)));
  assert.equal(alto.filter((n) => n[2] === 66).length, 2, "due fa# (66) nella voce in evidenza");
  assert.equal(clip["resta-in-do"].note.filter((n) => n[2] % 12 === 6).length, 0, "nella frase che resta in do nessun fa#");
  const fine = clip["va-in-sol"].note.filter((n) => n[0] === clip["va-in-sol"].note.at(-1)[0]).map((n) => n[2]).sort((a, b) => a - b);
  assert.deepEqual(fine, [43, 62, 67, 71], "l'ultimo accordo: sol2, re4, sol4, si4");
  const d = capitolo("modulazione").domande.find((q) => q.id === "ascolta-contralto");
  assert.equal(d.opzioni[d.giusta], "Due");
});

// --- Capitolo 17 «I modi antichi»: la scala che una voce usa e la finale, sulle note vere (stessa regola di
// teoria_figure.modo e scala_prevalente: per ogni nome di nota la forma piu' usata, poi la forma rispetto alla finale) ----
const MODI = { "0,2,3,5,7,9,10": "dorico", "0,1,3,5,7,8,10": "frigio", "0,2,4,6,7,9,11": "lidio", "0,2,4,5,7,9,10": "misolidio", "0,2,3,5,7,8,10": "eolio", "0,2,4,5,7,9,11": "ionico" };
/** Tutte le note (pause escluse) di una voce in tutto il brano: [{nome: "fa♯", ottava, b: numero di battuta}]. */
function tutteLeNote(slug, voce) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  return [...doc.querySelectorAll(`part[id="${sp.getAttribute("id")}"] > measure`)].flatMap((m) => [...m.querySelectorAll(":scope > note")]
    .filter((n) => n.querySelector("pitch") && !n.querySelector("chord")).map((n) => ({
      nome: NOMI[n.querySelector("step").textContent] + SEGNO[String(Number(n.querySelector("alter")?.textContent || 0))],
      ottava: Number(n.querySelector("octave").textContent), b: Number(m.getAttribute("number")) })));
}
const PC_SEGNO = (nome) => pcDi(`${nome.replace("♯", "#").replace("♭", "b")}4`);
/** Per ogni nome di nota la forma piu' usata (a parita' quella senza alterazione), nell'ordine do..si. */
function scalaPrevalente(nomi) {
  const conta = {};
  for (const n of nomi) { const l = n.replace(/[♯♭]/, ""); (conta[l] ||= {})[n] = (conta[l][n] || 0) + 1; }
  return ["do", "re", "mi", "fa", "sol", "la", "si"].filter((l) => conta[l]).map((l) =>
    Object.entries(conta[l]).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0]);
}
const modo = (nomi, finale) => {
  const pc = [...new Set(nomi.map(PC_SEGNO))];
  if (pc.length !== 7 || !pc.includes(PC_SEGNO(finale))) return null;
  return MODI[pc.map((x) => (x - PC_SEGNO(finale) + 12) % 12).sort((a, b) => a - b).join(",")] ?? null;
};
const vociDi = (slug) => JSON.parse(leggi(`content/generated/brani/${slug}.json`)).voci.map((v) => v.codice ?? v.voce ?? v.id ?? v);

test("capitolo 17: le regole pure (scala prevalente, modo) dicono quello che dice la pipeline", () => {
  assert.equal(modo(["re", "mi", "fa", "sol", "la", "si", "do"], "re"), "dorico");
  assert.equal(modo(["sol", "la", "si♭", "do", "re", "mi", "fa"], "sol"), "dorico");
  assert.equal(modo(["mi", "fa♯", "sol", "la", "si", "do", "re"], "mi"), "eolio");
  assert.equal(modo(["re", "mi", "fa", "fa♯", "sol", "la", "si", "do"], "re"), null);
  assert.deepEqual(scalaPrevalente(["fa", "fa", "fa♯", "sol", "si", "si♭", "re"]), ["re", "fa", "sol", "si"]);
  // e le scale delle clip del capitolo: ogni modo cambia UNA nota rispetto alla scala di confronto
  const clip = JSON.parse(leggi("content/teoria/clip/modi-antichi.json")).clip;
  const nomiMidi = (k) => clip[k].note.map((n) => ["do", "do♯", "re", "mi♭", "mi", "fa", "fa♯", "sol", "la♭", "la", "si♭", "si"][n[2] % 12]);
  assert.equal(modo(nomiMidi("modo-dorico"), "re"), "dorico");
  assert.equal(modo(nomiMidi("modo-frigio"), "mi"), "frigio");
  assert.equal(modo(nomiMidi("mi-minore"), "mi"), "eolio");
  assert.equal(modo(nomiMidi("modo-lidio"), "fa"), "lidio");
  assert.equal(modo(nomiMidi("modo-misolidio"), "sol"), "misolidio");
});

test("capitolo 17: Salve Regina (Josquin), un bemolle, finale sol, mai mib; il tenore usa solo sol la sib do re mi fa = dorico su sol", () => {
  const slug = "salve-regina-josquin";
  const r = capitolo("modi-antichi").sezioni.find((s) => s.id === "salve-regina").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "T", battuta: 1 });
  assert.equal(armatura(slug), -1);
  const voci = Object.fromEntries(["S", "A", "T", "B"].map((v) => [v, tutteLeNote(slug, v)]));
  assert.equal(voci.B.at(-1).nome, "sol"); assert.equal(voci.S.at(-1).nome, "sol");
  const tutte = Object.values(voci).flat().map((n) => n.nome);
  assert.equal(tutte.filter((n) => n === "mi♭").length, 0, "nessun mi♭ in tutto il brano");
  assert.ok(tutte.filter((n) => n === "mi").length > 90, "il mi naturale, sempre");
  assert.deepEqual([...new Set(voci.T.map((n) => n.nome))].sort(), ["do", "fa", "la", "mi", "re", "si♭", "sol"]);
  assert.equal(modo(voci.T.map((n) => n.nome), "sol"), "dorico");
  assert.equal(modo(scalaPrevalente(tutte), "sol"), "dorico", "e la scala prevalente di tutto il brano");
  // le alterazioni delle altre voci alle cadenze: ogni fa# del soprano sale subito al sol
  const s = voci.S;
  const faDiesis = s.map((n, i) => [n, s[i + 1]]).filter(([n]) => n.nome === "fa♯");
  assert.ok(faDiesis.length >= 5);
  for (const [n, dopo] of faDiesis) assert.equal(`${dopo.nome}${dopo.ottava}`, `sol${n.ottava}`, `b. ${n.b}`);
  assert.ok(["A", "S"].every((v) => voci[v].some((n) => n.nome === "do♯")), "qualche do# in soprano e contralto");
  assert.deepEqual(scritte(slug, "T", [1]), ["pausa:2 re4:2«Sal»"]);
  assert.deepEqual(noteTra(slug, "T", 1, 2).map((n) => n[2]), [62]);
});

test("capitolo 17: Parce mihi (Morales) bb. 129-131: fa maggiore -> mi; B fa3 -> mi3, S do5 -> si4, A sol# (ultimo accordo maggiore); fa# solo A bb. 100, 130", () => {
  const slug = "parce-mihi-domine-morales";
  const r = capitolo("modi-antichi").sezioni.find((s) => s.id === "parce-mihi").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "B", battuta: 129 });
  assert.doesNotMatch(leggi(`content/player/${slug}/score.musicxml`), /<fifths>\s*-?[1-9]/, "nessuna alterazione in chiave");
  assert.deepEqual([...new Set(metri(slug, "S").map((x) => x[1]))], ["2/2"]);
  // le stesse note della figura parce-mihi-cadenza (teoria_figure.PARCE_MIHI_SATB_129_131)
  // (la figura non mostra le legature di portamento che vengono dalla b. 128 o vanno oltre: qui si tolgono le parentesi)
  const senzaPortamento = (o) => Object.fromEntries(Object.entries(o).map(([v, r]) => [v, r.replace(/[()]/g, "")]));
  assert.deepEqual(senzaPortamento(satb(slug, 129)), { S: "do5:1", A: "la4:1~", T: "fa4:2 mi4:4 re4:4", B: "fa3:1" });
  assert.deepEqual(senzaPortamento(satb(slug, 130)), { S: "si4:1~", A: "la4:2 sol#4:4 fa#4:4", T: "mi4:1~", B: "mi3:1~" });
  assert.deepEqual(senzaPortamento(satb(slug, 131)), { S: "si4:1", A: "sol#4:1", T: "mi4:1", B: "mi3:1" });
  assert.equal(triade(Object.values(prime(slug, 129))), "fa maggiore");
  assert.equal(triade(Object.values(ultime(slug, 131))), "mi maggiore");
  assert.equal((pcDi("fa3") - pcDi("mi3") + 12) % 12, 1, "il basso scende di un semitono");
  const voci = Object.fromEntries(["S", "A", "T", "B"].map((v) => [v, tutteLeNote(slug, v)]));
  assert.ok(Object.values(voci).every((n) => n.at(-1).nome === "mi" || n.at(-1).nome === "sol♯" || n.at(-1).nome === "si"));
  assert.equal(voci.B.at(-1).nome, "mi", "la finale: mi");
  const diesis = Object.entries(voci).flatMap(([v, n]) => n.filter((x) => x.nome === "fa♯").map((x) => `${v}${x.b}`));
  assert.deepEqual(diesis, ["A100", "A130"]);
  const tutte = Object.values(voci).flat().map((n) => n.nome);
  assert.equal(modo(scalaPrevalente(tutte), "mi"), "frigio");
  assert.deepEqual(suonanoNelPlayer(slug, 129), { S: [72], A: [69], T: [65], B: [53] });
  assert.deepEqual(suonanoNelPlayer(slug, 131), { S: [71], A: [68], T: [64], B: [52] });
});

test("capitolo 17: Os justi (Bruckner): 71 battute, nessuna alterazione, tutte e 8 le voci finiscono su fa; S1 bb. 4-7 come la figura", () => {
  const slug = "os-justi-bruckner";
  const r = capitolo("modi-antichi").sezioni.find((s) => s.id === "os-justi").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S1", battuta: 4 });
  const xml = leggi(`content/player/${slug}/score.musicxml`);
  assert.doesNotMatch(xml, /<alter>|<accidental/, "nessuna alterazione accanto alle note");
  assert.doesNotMatch(xml, /<fifths>\s*-?[1-9]/, "nessuna in chiave");
  const voci = vociDi(slug);
  assert.deepEqual(voci, ["S1", "S2", "A1", "A2", "T1", "T2", "B1", "B2"]);
  const sync = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute.map((b) => Number(b.numero)).filter(Number.isFinite);
  assert.equal(Math.max(...sync), 71);
  for (const v of voci) assert.equal(tutteLeNote(slug, v).at(-1).nome, "fa", v);
  const tutte = voci.flatMap((v) => tutteLeNote(slug, v).map((n) => n.nome));
  assert.equal(modo(tutte, "fa"), "lidio");
  assert.ok(tutte.filter((n) => n === "si").length > 100);
  // l'«Alleluja» finale (bb. 70-71): tutte le voci cantano le stesse note, all'unisono o all'ottava
  const fine = voci.map((v) => scritte(slug, v, [70, 71]).join(" ").replace(/«[^»]*»/g, "").split(" ").map((t) => t.split(":")[0].replace(/\d$/, "")).join(" "));
  assert.equal(new Set(fine).size, 1, fine.join(" | "));
  // le stesse note della figura os-justi-sapientiam (teoria_figure.OS_JUSTI_SATB_4_7), voce per voce
  const fig = { S1: ["re5:4. re5:8 re5:2", "si4:2 do5:4 la4:4", "si4:2. do5:4", "la4:2 pausa:2"],
    A1: ["la4:4. la4:8 la4:2", "sol4:2 mi4:4 mi4:8 la4:8", "la4:4 sol4:8 fa4:8 mi4:8 re4:8 do4:4", "do4:2 pausa:2"],
    T1: ["fa4:4. fa4:8 fa4:2", "re4:2 do4:4 do4:4", "si3:4. la3:8 sol3:4 sol3:4", "la3:2 do4:2"],
    B1: ["re3:4. re3:8 re3:2", "sol3:2 la3:4 la3:4", "mi3:2. mi3:4", "fa3:2 fa3:2"] };
  for (const [v, righe] of Object.entries(fig)) assert.deepEqual(senzaSillabe(scritte(slug, v, [4, 5, 6, 7])).map((x) => x.replace(/[()]/g, "")), righe, v);
  assert.deepEqual(scritte(slug, "S1", [5, 6, 7]).map((x) => x.match(/«[^»]*»/)[0]), ["«sa»", "«en»", "«am,»"]);
  const b7 = Object.fromEntries(Object.keys(fig).map((v) => [v, scritte(slug, v, [7])[0].split(" ")[0].split(":")[0].replace(/[()]/g, "")]));
  assert.equal(triade(Object.values(b7)), "fa maggiore");
  assert.deepEqual(noteTra(slug, "S1", 5, 7).map((n) => n[2]), [71, 72, 69, 71, 72]);
});

test("capitolo 17: Veni sponsa Christi (Palestrina) bb. 129-133: fa maggiore col fa naturale, poi do, re, sol; il soprano ha il fa# solo a b. 132, ambito fa4-sol5", () => {
  const slug = "veni-sponsa-christi-palestrina";
  const r = capitolo("modi-antichi").sezioni.find((s) => s.id === "veni-sponsa").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "S", battuta: 129 });
  assert.doesNotMatch(leggi(`content/player/${slug}/score.musicxml`), /<fifths>\s*-?[1-9]/);
  // le stesse note della figura veni-sponsa-finale (teoria_figure.VENI_SPONSA_SATB_129_133)
  const fig = { S: ["la4:2 do5:2~", "do5:4 si4:4 la4:2~", "la4:4 sol4:4 sol4:2~", "sol4:2 fa#4:2", "sol4:1"],
    A: ["do4:1", "fa4:1", "mi4:1", "re4:1", "re4:1"], T: ["la3:2 la3:2", "do4:1~", "do4:2 si3:2", "la3:1", "sol3:1"],
    B: ["fa3:1~", "fa3:1", "do3:1", "re3:1", "sol3:1"] };
  for (const [v, righe] of Object.entries(fig)) {
    // l'ultimo accordo continua, legato, nella b. 134: la figura si ferma alla 133 senza la legatura
    const r133 = senzaSillabe(scritte(slug, v, [129, 130, 131, 132, 133])).map((x) => x.replace(/[()]/g, ""));
    assert.deepEqual([...r133.slice(0, 4), r133[4].replace(/~$/, "")], righe, v);
    if (r133[4].endsWith("~")) assert.equal(senzaSillabe(scritte(slug, v, [134]))[0].split(" ")[0].split(":")[0].replace(/[()]/g, ""), righe[4].split(":")[0], `${v}: la stessa nota nella b. 134`);
  }
  assert.equal(triade(Object.values(prime(slug, 129))), "fa maggiore");
  const s = tutteLeNote(slug, "S");
  assert.deepEqual(s.filter((n) => n.nome === "fa♯").map((n) => n.b), [132]);
  assert.ok(s.filter((n) => n.nome === "fa").length >= 10);
  assert.equal(s.at(-1).nome + s.at(-1).ottava, "sol4", "la finale del soprano");
  const midi = (n) => PC_SEGNO(n.nome) + 12 * (n.ottava + 1);
  assert.deepEqual([Math.min(...s.map(midi)), Math.max(...s.map(midi))], [65, 79], "ambito: fa4 - sol5");
  const tutte = ["S", "A", "T", "B"].flatMap((v) => tutteLeNote(slug, v).map((n) => n.nome));
  assert.equal(modo(scalaPrevalente(tutte), "sol"), "misolidio");
  assert.equal(tutteLeNote(slug, "B").at(-1).nome, "sol");
  assert.deepEqual(suonanoNelPlayer(slug, 129), { S: [69], A: [60], T: [57], B: [53] });
  assert.deepEqual(suonanoNelPlayer(slug, 133), { S: [67], A: [62], T: [55], B: [55] });
});

// --- Capitolo 18 «Imitazione e contrappunto»: entrate, soggetto e risposta, voce per voce (stessa regola di
// teoria_figure.imitazione: stessi passi in gradi della scala e stesse durate = la stessa melodia) -------------------
const GRADO = { do: 0, re: 1, mi: 2, fa: 3, sol: 4, la: 5, si: 6 };
/** Le prime `n` note cantate di una voce dalla battuta `da` (pause saltate, legature di valore unite): [{nome, ottava, quarti, b, t}]
 * con t = istante d'attacco in semiminime dall'inizio della battuta `da`. */
function soggettoDi(slug, voce, da, n = 6) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  const parte = doc.querySelector(`part[id="${sp.getAttribute("id")}"]`);
  let div = 1, t = 0; const out = [];
  for (const m of parte.querySelectorAll(":scope > measure")) {
    const d = m.querySelector("attributes divisions"); if (d) div = Number(d.textContent);
    const k = Number(m.getAttribute("number"));
    for (const x of m.querySelectorAll(":scope > note")) {
      if (x.querySelector("chord")) continue;
      const q = Number(x.querySelector("duration").textContent) / div;
      if (k >= da && x.querySelector("pitch")) {
        const tie = [...x.querySelectorAll("tie")].map((e) => e.getAttribute("type"));
        if (tie.includes("stop") && out.length) out.at(-1).quarti += q;
        else out.push({ nome: NOMI[x.querySelector("step").textContent] + SEGNO[String(Number(x.querySelector("alter")?.textContent || 0))],
          ottava: Number(x.querySelector("octave").textContent), quarti: q, b: k, t });
      }
      if (k >= da) t += q;
    }
    if (out.length > n) break;
  }
  return out.slice(0, n);
}
const grado = (x) => x.ottava * 7 + GRADO[x.nome.replace(/[♯♭]/, "")];
/** Quante note dall'inizio hanno gli stessi passi (in gradi) e le stesse durate, e la distanza in gradi fra le prime note. */
function imitazione(a, b) {
  let k = 0;
  while (k < Math.min(a.length, b.length) && a[k].quarti === b[k].quarti && (k === 0 || grado(a[k]) - grado(a[k - 1]) === grado(b[k]) - grado(b[k - 1]))) k++;
  return { note_uguali: k, gradi: grado(b[0]) - grado(a[0]) };
}

test("capitolo 18: le clip del canone: il tenore canta la melodia del soprano un'ottava sotto, due battute dopo", () => {
  const clip = JSON.parse(leggi("content/teoria/clip/imitazione-e-contrappunto.json")).clip;
  const sola = clip["fra-martino"].note.map((n) => n[2]);
  const canone = clip["fra-martino-canone"].note;
  const tenore = canone.filter((n) => n[2] < 72 && n[2] < Math.min(...sola));
  assert.deepEqual(tenore.map((n) => n[2] + 12), sola.slice(0, tenore.length), "le stesse note un'ottava sotto");
  assert.equal(tenore.length, 8, "il tenore canta le prime due battute della melodia");
  assert.equal(tenore[0][0], canone.filter((n) => !tenore.includes(n))[8][0], "e comincia insieme alla terza battuta del soprano");
});

test("capitolo 18: Ave Maria (Josquin) bb. 1-8: S b. 1, A b. 3 un'ottava sotto, T b. 5 sulle note del contralto, B b. 7 un'ottava sotto il tenore", () => {
  const slug = "ave-maria-josquin";
  const r = capitolo("imitazione-e-contrappunto").sezioni.find((s) => s.id === "entrate").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "T", battuta: 5 });
  assert.doesNotMatch(leggi(`content/player/${slug}/score.musicxml`), /<fifths>\s*-?[1-9]/);
  // le stesse note della figura ave-maria-entrate (teoria_figure.AVE_MARIA_SATB_1_7), voce per voce
  const fig = { S: ["sol4:2 do5:2~", "do5:2 do5:2", "re5:2 mi5:2", "do5:1", "pausa:1", "pausa:1", "pausa:1"],
    A: ["pausa:1", "pausa:1", "sol3:2 do4:2~", "do4:2 do4:2", "re4:2 mi4:2", "do4:1", "pausa:1"],
    T: ["pausa:1", "pausa:1", "pausa:1", "pausa:1", "sol3:2 do4:2~", "do4:2 do4:2", "re4:2 mi4:2"],
    B: ["pausa:1", "pausa:1", "pausa:1", "pausa:1", "pausa:1", "pausa:1", "sol2:2 do3:2~"] };
  for (const [v, righe] of Object.entries(fig)) assert.deepEqual(senzaSillabe(scritte(slug, v, [1, 2, 3, 4, 5, 6, 7])), righe, v);
  const s = Object.fromEntries(["S", "A", "T", "B"].map((v) => [v, soggettoDi(slug, v, 1)]));
  assert.deepEqual(s.S.map((x) => `${x.nome}${x.ottava}`), ["sol4", "do5", "do5", "re5", "mi5", "do5"]);
  assert.deepEqual(["S", "A", "T", "B"].map((v) => s[v][0].b), [1, 3, 5, 7], "le entrate: due battute l'una dall'altra");
  assert.deepEqual(imitazione(s.S, s.A), { note_uguali: 6, gradi: -7 });
  assert.deepEqual(imitazione(s.A, s.T), { note_uguali: 6, gradi: 0 });
  assert.deepEqual(imitazione(s.T, s.B), { note_uguali: 6, gradi: -7 });
  assert.deepEqual(["S", "A", "T", "B"].map((v) => scritte(slug, v, [s[v][0].b])[0].match(/«([^»]*)»/)[1]), ["A", "A", "A", "A"]);
  // nel player: le prime note di ogni voce e la battuta d'attacco
  const sync = JSON.parse(leggi(`content/player/${slug}/sync.json`)).battute;
  const battutaDi = (ms) => sync.filter((b) => b.t * 1000 <= ms + 5).at(-1).numero;
  const parti = Object.fromEntries(JSON.parse(leggi(`content/player/${slug}/note.json`)).parti.filter((p) => p.tipo === "voce").map((p) => [p.voce, p.note]));
  assert.deepEqual(["S", "A", "T", "B"].map((v) => battutaDi(parti[v][0][0])), ["1", "3", "5", "7"]);
  assert.deepEqual(["S", "A", "T", "B"].map((v) => parti[v][0][2]), [67, 55, 55, 43]);
});

test("capitolo 18: Sicut cervus (Palestrina): T b. 1 sol3, A b. 3 re4 (quinta sopra, 4 note uguali poi terza invece di quarta), S b. 4 e B b. 6 come il tenore", () => {
  const slug = "sicut-cervus-palestrina";
  const r = capitolo("imitazione-e-contrappunto").sezioni.find((s) => s.id === "soggetto").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "A", battuta: 3 });
  assert.equal(armatura(slug), 1);
  // le stesse note della figura sicut-cervus-entrate (teoria_figure.SICUT_CERVUS_SATB_1_6)
  const fig = { S: ["pausa:1", "pausa:1", "pausa:1", "pausa:2 sol4:2~", "sol4:2 sol4:2", "la4:2 sol4:4 re4:4"],
    A: ["pausa:1", "pausa:1", "re4:1", "re4:2 mi4:2", "re4:4 si3:4 mi4:4. re4:8", "mi4:4 fa#4:4 sol4:2"],
    T: ["sol3:1", "sol3:2 la3:2", "sol3:4 re3:4 sol3:4. la3:8", "si3:4 si3:4 do4:2", "si3:4 sol3:4 do4:4. si3:8", "do4:4 re4:4 si3:2~"],
    B: ["pausa:1", "pausa:1", "pausa:1", "pausa:1", "pausa:1", "pausa:2 sol3:2~"] };
  for (const [v, righe] of Object.entries(fig)) {
    const r6 = senzaSillabe(scritte(slug, v, [1, 2, 3, 4, 5, 6]));
    // la figura si ferma alla b. 6: le note legate alla b. 7 vi compaiono senza la legatura
    assert.deepEqual([...r6.slice(0, 5), r6[5].replace(/~$/, "")], righe.map((x, i) => (i === 5 ? x.replace(/~$/, "") : x)), v);
  }
  const s = Object.fromEntries(["S", "A", "T", "B"].map((v) => [v, soggettoDi(slug, v, 1)]));
  assert.deepEqual(s.T.map((x) => `${x.nome}${x.ottava}`), ["sol3", "sol3", "la3", "sol3", "re3", "sol3"]);
  assert.deepEqual(s.A.map((x) => `${x.nome}${x.ottava}`).slice(0, 5), ["re4", "re4", "mi4", "re4", "si3"]);
  assert.deepEqual(imitazione(s.T, s.A), { note_uguali: 4, gradi: 4 }, "una quinta sopra, uguale per quattro note");
  assert.deepEqual([grado(s.T[4]) - grado(s.T[3]), grado(s.A[4]) - grado(s.A[3])], [-3, -2], "il tenore scende di quarta, il contralto di terza");
  assert.deepEqual(s.T.slice(0, 5).map((x) => x.quarti), s.A.slice(0, 5).map((x) => x.quarti), "lo stesso ritmo");
  assert.deepEqual(imitazione(s.T, s.S), { note_uguali: 6, gradi: 7 });
  assert.deepEqual(imitazione(s.T, s.B), { note_uguali: 6, gradi: 0 });
  assert.deepEqual(["T", "A", "S", "B"].map((v) => [s[v][0].b, s[v][0].t % 4]), [[1, 0], [3, 0], [4, 2], [6, 2]], "S e B a meta' battuta");
  assert.deepEqual(scritte(slug, "T", [1, 2, 3]).join(" ").match(/«[^»]*»/g), ["«Si»", "«cut»", "«cer»", "«vus»", "«de»", "«si»", "«de»"]);
  assert.deepEqual(noteTra(slug, "A", 3, 5).map((n) => n[2]), [62, 62, 64]);
});

test("capitolo 18: O magnum mysterium (Byrd) bb. 18-21 «ut animalia»: T b. 18, A due minime dopo sulle stesse note; poi S b. 19 (sib), T b. 20, A b. 21 (re)", () => {
  const slug = "o-magnum-mysterium-beata-virgo-byrd";
  const r = capitolo("imitazione-e-contrappunto").sezioni.find((s) => s.id === "imitazione-canone").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: slug, voce: "A", battuta: 18 });
  assert.equal(armatura(slug), -1);
  assert.deepEqual(metri(slug, "S")[0], [1, "4/2"]);
  // le stesse note della figura byrd-ut-animalia (teoria_figure.BYRD_AT_18_19): contralto e tenore
  assert.deepEqual(senzaSillabe(scritte(slug, "A", [18, 19])).map((x) => x.replace(/[()]/g, "")), ["sol4:1 pausa:2 sol4:2", "re4:2 mib4:2 sib3:2. do4:4"]);
  assert.deepEqual(senzaSillabe(scritte(slug, "T", [18, 19])).map((x) => x.replace(/[()]/g, "")), ["si3:2 sol4:2 re4:2 mib4:2", "sib3:2. do4:4 re4:1"]);
  // le entrate di «ut»: la nota con la sillaba «ut» e le cinque che seguono
  const entrata = (v, b) => {
    const toks = scritte(slug, v, [b])[0].split(" ");
    const note = toks.filter((t) => !t.startsWith("pausa"));
    const i = note.findIndex((t) => t.includes("«ut»"));
    return soggettoDi(slug, v, b, 12).slice(i, i + 6);
  };
  const T18 = entrata("T", 18), A18 = entrata("A", 18), S19 = entrata("S", 19), T20 = entrata("T", 20), A21 = entrata("A", 21);
  assert.deepEqual(T18.map((x) => `${x.nome}${x.ottava}`), ["sol4", "re4", "mi♭4", "si♭3", "do4", "re4"]);
  assert.deepEqual(A18.map((x) => `${x.nome}${x.ottava}`), T18.map((x) => `${x.nome}${x.ottava}`), "le stesse note");
  assert.deepEqual(A18.map((x) => x.quarti), T18.map((x) => x.quarti), "lo stesso ritmo");
  assert.equal(A18[0].t - T18[0].t, 4, "il contralto entra due minime (quattro semiminime) dopo");
  for (const [nome, x, primo] of [["S19", S19, "si♭4"], ["T20", T20, "si♭3"], ["A21", A21, "re4"]]) {
    assert.equal(`${x[0].nome}${x[0].ottava}`, primo, nome);
    assert.ok(imitazione(T18, x).note_uguali >= 5, `${nome}: stesso ritmo e stessi passi (al piu' l'ultima nota dura diversamente)`);
    assert.deepEqual(x.slice(1).map((n, i) => grado(n) - grado(x[i])), T18.slice(1).map((n, i) => grado(n) - grado(T18[i])), `${nome}: gli stessi passi, tutti e sei`);
  }
  assert.deepEqual(noteTra(slug, "T", 18, 20).map((n) => n[2]).slice(1, 7), [67, 62, 63, 58, 60, 62]);
});

// --- Capitolo 19 «Parola e musica»: sillabe sotto le note, accenti, respiri, voce per voce ---------------------------
/** La scrittura di una figura (teoria_figure della pipeline) come la restituisce `scritte`: senza le note in evidenza
 * («*»), le travature («[ ]»), le dinamiche («!p») e i segni di sillaba che continua o si estende («-», «_»). */
const comeScritto = (righe) => righe.map((r) => r.split(" ").filter((t) => t && t !== "[" && t !== "]" && !t.startsWith("!"))
  .join(" ").replace(/\*/g, "").replace(/[-_]»/g, "»").replace(/ \]/g, ""));
/** Ogni nota o pausa di una parte, in ordine: {k: battuta, pausa, respiro, testo, sillabico, inizio (semiminime dall'inizio della battuta), durata}. */
function sequenza(slug, voce) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  const out = [];
  let div = 1;
  for (const m of doc.querySelectorAll(`part[id="${sp.getAttribute("id")}"] > measure`)) {
    div = Number(m.querySelector(":scope > attributes > divisions")?.textContent || div);
    let t = 0;
    for (const n of m.querySelectorAll(":scope > note")) {
      if (n.querySelector("chord")) continue;
      const d = Number(n.querySelector("duration")?.textContent || 0) / div;
      out.push({ k: Number(m.getAttribute("number")), pausa: !!n.querySelector("rest"), respiro: !!n.querySelector("notations breath-mark"),
        testo: n.querySelector("lyric text")?.textContent ?? null, sillabico: n.querySelector("lyric syllabic")?.textContent ?? null,
        nome: n.querySelector("pitch") ? `${NOMI[n.querySelector("step").textContent]}${{ 1: "#", "-1": "b" }[n.querySelector("alter")?.textContent] || ""}${n.querySelector("octave").textContent}` : null,
        inizio: t, durata: d });
      t += d;
    }
  }
  return out;
}
const sezione19 = (id) => capitolo("parola-e-musica").sezioni.find((s) => s.id === id);
const DING = "ding-dong-merrily-on-high-wood";
const CASULANA = "morir-non-puo-il-mio-cuore-casulana";

test("capitolo 19: Ding dong, soprano bb. 2-5 sillabico (14 note, 14 sillabe), come la figura e nel player", () => {
  const r = sezione19("sillabico").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: DING, voce: "S", battuta: 2 });
  // teoria_figure.DING_DONG_SOPRANO_2_5
  const FIG = ["sib4:4«Ding» sib4:4«dong!» [ do5:8«mer-» sib4:8«ri-» ] [ la4:8«ly» sol4:8«on» ]", "fa4:2.«high» fa4:4«in»",
    "sol4:4«heav'n» sib4:4«the» sib4:4«bells» la4:4«are»", "sib4:2«ring-» sib4:2«ing:»"];
  assert.deepEqual(scritte(DING, "S", [2, 3, 4, 5]), comeScritto(FIG));
  const n = sequenza(DING, "S").filter((x) => x.k >= 2 && x.k <= 5 && !x.pausa);
  assert.equal(n.length, 14);
  assert.ok(n.every((x) => x.testo), "ogni nota ha la sua sillaba");
  assert.equal(armatura(DING), -2);
  assert.equal(noteTra(DING, "S", 2, 6).length, 14, "nel player: 14 note");
  assert.match(r.testo, /quattordici note e quattordici sillabe/);
});

test("capitolo 19: Ding dong, soprano bb. 10-15: «Glo-» su 31 note, «ri» sull'ultima croma della b. 15", () => {
  const r = sezione19("melisma").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: DING, voce: "S", battuta: 10 });
  // teoria_figure.DING_DONG_SOPRANO_10_15
  const FIG = ["fa5:4.«Glo-» mib5:8 [ re5:8 mib5:8 fa5:8 re5:8 ]", "mib5:4. re5:8 [ do5:8 re5:8 mib5:8 do5:8 ]",
    "(re5:4. do5:8 [ sib4:8 do5:8 re5:8 sib4:8 ]", "do5:4. sib4:8 [ la4:8 sib4:8 do5:8 la4:8 ]", "sib4:4. la4:8 [ sol4:8 la4:8 sib4:8 sol4:8) ]",
    "(la4:4. sol4:8)«ri-» fa4:4«a,» fa4:4«Ho-»"];
  assert.deepEqual(scritte(DING, "S", [10, 11, 12, 13, 14, 15]), comeScritto(FIG));
  const s = sequenza(DING, "S").filter((x) => x.k >= 10 && x.k <= 15 && !x.pausa);
  const da = s.findIndex((x) => x.testo === "Glo"), a = s.findIndex((x) => x.testo === "ri");
  assert.equal(a - da, 31);
  assert.deepEqual([s[da].k, s[a].k, s[a].durata, s[a].inizio], [10, 15, 0.5, 1.5], "«ri» sulla croma dopo il la puntato");
  assert.equal(noteTra(DING, "S", 10, 16).length, 34, "nel player: 31 + «ri-a, Ho-»");
  assert.match(r.testo, /trentuno note/);
});

test("capitolo 19: Ave verum (Mozart), soprano bb. 7-10: na e vir sul 1° tempo, ri sul 3°, «ne» semibreve sul 1° col respiro", () => {
  const r = sezione19("accento-latino").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: AVE_VERUM, voce: "S", battuta: 7 });
  // teoria_figure.AVE_VERUM_SOPRANO_7_10
  const FIG = ["*mi4:2.«na-» mi4:4«tum»", "fa#4:4«de» fa#4:4«Ma-» *sol4:4«ri-» sol4:4«a»", "*sol4:2«vir-» fa#4:4 fa#4:4«gi-»", "mi4:1'«ne,»"];
  assert.deepEqual(scritte(AVE_VERUM, "S", [7, 8, 9, 10]), comeScritto(FIG));
  const s = sequenza(AVE_VERUM, "S").filter((x) => x.k >= 7 && x.k <= 10);
  const at = (t) => s.find((x) => x.testo === t);
  assert.deepEqual(["na", "ri", "vir", "ne,"].map((t) => at(t).inizio), [0, 2, 0, 0]);
  assert.equal(at("ne,").durata, 4);
  assert.ok(s.every((x) => x.durata <= 4) && at("ne,").respiro);
  assert.deepEqual([...new Set(metri(AVE_VERUM, "S").map((x) => x[1]))], ["C"]);
  assert.match(r.testo, /«na» e «vir» sul primo tempo della battuta, «ri» sul terzo/);
});

test("capitolo 19: Casulana, soprano bb. 1-6 in 4/2: accenti su 1° o 3° tempo, «pia» sul 4° ed e' la nota piu' alta, «puo'il»", () => {
  const r = sezione19("accento-italiano").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: CASULANA, voce: "S", battuta: 1 });
  // teoria_figure.CASULANA_SOPRANO_1_6
  const FIG = ["sol4:1«Mo-» *sib4:1~«rir»", "sib4:2 sol4:2«non» sib4:2«puo'il» do5:2«mio»", "*sib4:2.«cuo-» [ la4:8 sol4:8 ] la4:1",
    "sol4:2«re,» sol4:2«uc-» *sib4:4.«ci-» sib4:8«der-» sib4:4«lo» sib4:4«vor-»", "*la4:2«rei,» sol4:2«poi» sib4:4«che» do5:4«vi» *re5:2«pia-»",
    "si4:1«ce.» pausa:1"];
  assert.deepEqual(scritte(CASULANA, "S", [1, 2, 3, 4, 5, 6]), comeScritto(FIG));
  const s = sequenza(CASULANA, "S").filter((x) => x.k >= 1 && x.k <= 6);
  const at = (t) => s.find((x) => x.testo === t);
  // in semiminime: 0 = primo tempo, 4 = terzo, 6 = quarto (quattro minime per battuta)
  assert.deepEqual(["rir", "cuo", "ci", "rei,", "pia"].map((t) => at(t).inizio), [4, 0, 4, 0, 6]);
  assert.deepEqual([at("ce.").k, at("ce.").inizio, at("ce.").durata], [6, 0, 4]);
  const PC = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
  const altezza = (n) => { const m = /^(do|re|mi|fa|sol|la|si)(#|b)?(\d)$/.exec(n); return Number(m[3]) * 12 + PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0); };
  const piuAlta = Math.max(...s.filter((x) => x.nome).map((x) => altezza(x.nome)));
  assert.equal(altezza(at("pia").nome), piuAlta);
  assert.equal(s.filter((x) => x.nome && altezza(x.nome) === piuAlta).length, 1, "una sola volta");
  assert.deepEqual(metri(CASULANA, "S").map((x) => x[1]).slice(0, 1), ["4/2"]);
  assert.equal(armatura(CASULANA), -1);
  assert.equal(at("cuo").k, 3);
  assert.deepEqual(s.filter((x) => x.k === 3).map((x) => x.testo), ["cuo", null, null, null], "piccolo melisma su «cuo»");
  assert.match(r.testo, /«puo'il»/);
});

test("capitolo 19: respiri e pause a fine parola (Ave verum: 9 respiri, 3 pause dopo la punteggiatura; Casulana: 6 pause, 5 dopo la punteggiatura)", () => {
  const r = sezione19("respiro").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: AVE_VERUM, voce: "S", battuta: 10 });
  /** Per ogni respiro (o gruppo di pause): l'ultima sillaba cantata prima e se chiudeva la parola. */
  const fermate = (seq, conRespiri) => {
    const out = [];
    let ultima = null;
    seq.forEach((x, i) => {
      if (x.testo) ultima = x;
      if (x.pausa && !seq[i - 1]?.pausa && ultima) out.push({ tipo: "pausa", sillaba: ultima });
      if (conRespiri && x.respiro) out.push({ tipo: "respiro", sillaba: ultima });
    });
    return out;
  };
  const fineParola = (s) => s.sillabico === "end" || s.sillabico === "single";
  const punteggiatura = (s) => /[.,;:!?]$/.test(s.testo);
  const av = fermate(sequenza(AVE_VERUM, "S"), true);
  assert.equal(av.filter((f) => f.tipo === "respiro").length, 9);
  assert.equal(av.filter((f) => f.tipo === "pausa").length, 3);
  assert.ok(av.every((f) => fineParola(f.sillaba)), "mai dentro una parola");
  assert.ok(av.filter((f) => f.tipo === "pausa").every((f) => punteggiatura(f.sillaba)));
  const ca = fermate(sequenza(CASULANA, "S"), false);
  assert.equal(ca.length, 6);
  assert.ok(ca.every((f) => fineParola(f.sillaba)));
  assert.equal(ca.filter((f) => punteggiatura(f.sillaba)).length, 5);
  assert.match(r.testo, /nove segni di respiro e tre pause/);
  assert.match(r.testo, /si ferma sei volte, sempre alla fine di una parola, e cinque volte su sei/);
});

// --- Capitolo 20 «Leggere una partitura corale»: sistema, ritornelli svolti, da capo, dinamiche, voce per voce ---------
const sezione20 = (id) => capitolo("leggere-una-partitura-corale").sezioni.find((s) => s.id === id);
const COVENTRY = "the-coventry-carol";
const BYRD_OMM = "o-magnum-mysterium-beata-virgo-byrd";
/** Le dinamiche scritte di una parte: [[battuta, "p" | "cresc." ...]], dai <direction> del MusicXML (segni e parole). */
function dinamiche(slug, voce) {
  const doc = new new JSDOM("").window.DOMParser().parseFromString(leggi(`content/player/${slug}/score.musicxml`), "application/xml");
  const sp = [...doc.querySelectorAll("score-part")].find((p) => p.querySelector("part-name")?.textContent.trim() === voce);
  return [...doc.querySelectorAll(`part[id="${sp.getAttribute("id")}"] > measure`)].flatMap((m) => [...m.querySelectorAll(":scope > direction")].flatMap((d) => {
    const k = Number(m.getAttribute("number"));
    const segni = [...d.querySelectorAll("dynamics > *")].map((x) => x.tagName);
    const parole = [...d.querySelectorAll("words")].map((x) => x.textContent.trim()).filter((x) => /^(cresc|dim|decresc)/.test(x));
    const forcelle = [...d.querySelectorAll("wedge")].map((x) => x.getAttribute("type")).filter((t) => t !== "stop").map((t) => (t === "crescendo" ? "<" : ">"));
    return [...segni, ...parole, ...forcelle].map((x) => [k, x]);
  }));
}

test("capitolo 20: Coventry Carol bb. 1-4: le quattro voci come la figura, stesse sillabe insieme; il contralto: 8 note, 7 re e un fa", () => {
  const r = sezione20("sistema").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: COVENTRY, voce: "A", battuta: 1 });
  // teoria_figure.COVENTRY_SATB_1_4
  const FIG = [["!p sol4:4«Lul-» sol4:4«ly,» fa#4:4«Thou»", "!p re4:4«Lul-» re4:4«ly,» re4:4«Thou»", "!p sib3:4«Lul-» sib3:4«ly,» la3:4«Thou»", "!p sol3:4«Lul-» sol3:4«ly,» re3:4«Thou»"],
    ["sol4:2«lit-» sib4:4«tle»", "re4:2«lit-» re4:4«tle»", "sib3:2«lit-» sib3:4«tle»", "sol3:2«lit-» sol3:4«tle»"],
    ["la4:2«ti-» sol4:4«ny»", "fa4:2«ti-» re4:4«ny»", "do4:2«ti-» sib3:4«ny»", "fa3:2«ti-» sol3:4«ny»"],
    ["fa#4:2.«Child,»", "re4:2.«Child,»", "la3:2.«Child,»", "re3:2.«Child,»"]];
  ["S", "A", "T", "B"].forEach((v, i) => assert.deepEqual(scritte(COVENTRY, v, [1, 2, 3, 4]), comeScritto(FIG.map((b) => b[i])), v));
  const ritmo = (v) => sequenza(COVENTRY, v).filter((x) => x.k <= 4).map((x) => [x.k, x.inizio, x.durata, x.testo]);
  for (const v of ["A", "T", "B"]) assert.deepEqual(ritmo(v), ritmo("S"), `${v}: stesso ritmo e stesse sillabe del soprano`);
  assert.equal(armatura(COVENTRY), -2);
  assert.deepEqual([...new Set(metri(COVENTRY, "S").map((x) => x[1]))].slice(0, 1), ["3/4"]);
  const alto = sequenza(COVENTRY, "A").filter((x) => x.k <= 4 && !x.pausa).map((x) => x.nome);
  assert.equal(alto.length, 8);
  assert.deepEqual([alto.filter((n) => n === "re4").length, alto.filter((n) => n === "fa4").length], [7, 1]);
  assert.match(r.testo, /otto note: sette sono re, una sola è fa/);
  assert.deepEqual(["S", "A", "T", "B"].map((v) => chiave(COVENTRY, v)), ["G2", "G2", "G2-1", "F4"], "le chiavi della figura");
});

test("capitolo 20: Coventry Carol, prima strofa: p b. 1, cresc. b. 5, mf b. 8, dim. b. 11, pp b. 13, uguali nelle quattro voci", () => {
  const r = sezione20("dinamiche").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: COVENTRY, voce: "S", battuta: 5 });
  const STROFA = [[1, "p"], [5, "cresc."], [8, "mf"], [11, "dim."], [13, "pp"]];
  for (const v of ["S", "A", "T", "B"]) assert.deepEqual(dinamiche(COVENTRY, v).filter(([k]) => k <= 16), STROFA, v);
  assert.match(r.testo, /p alla battuta 1, cresc\. alla 5, mf alla 8, dim\. alla 11, pp alla 13/);
});

test("capitolo 20: Beata Virgo (Byrd): il da capo scritto per esteso, bb. 77-93 = 46-62 in tutte le voci; bb. 63-76 il basso tace", () => {
  const r = sezione20("da-capo").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: BYRD_OMM, voce: "B", battuta: 77 });
  const da = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  for (const v of ["S", "A", "T", "B"]) {
    const fine = scritte(BYRD_OMM, v, da(77, 93));
    assert.ok(fine.at(-1).includes("^"), `${v}: la corona finale a b. 93`);
    // note, ritmi e sillabe uguali (le legature di portamento dell'edizione non sempre: B b. 48 non apre quella della b. 79)
    const nude = (righe) => righe.map((x) => x.replace(/[()^]/g, ""));
    assert.deepEqual(nude(fine), nude(scritte(BYRD_OMM, v, da(46, 62))), `${v}: nota per nota`);
    assert.ok(!scritte(BYRD_OMM, v, [62])[0].includes("^"), `${v}: alla b. 62 nessuna corona`);
  }
  assert.ok(sequenza(BYRD_OMM, "B").filter((x) => x.k >= 63 && x.k <= 76).every((x) => x.pausa), "il basso tace");
  for (const v of ["S", "A", "T"]) assert.ok(sequenza(BYRD_OMM, v).some((x) => x.k >= 63 && x.k <= 76 && !x.pausa), `${v} canta il verso`);
  assert.deepEqual(noteTra(BYRD_OMM, "B", 63, 77), [], "nel player il basso non ha note");
  assert.equal(JSON.parse(leggi(`content/player/${BYRD_OMM}/sync.json`)).battute.length, 93);
  assert.match(r.testo, /le battute 77-93 ripetono le 46-62 nota per nota/);
});

test("capitolo 20: nel player nessun ritornello, casella, segno o da capo; battute sempre numerate di seguito (tutti i brani)", () => {
  const brani = readdirSync(new URL("../content/player/", import.meta.url)).filter((s) => { try { leggi(`content/player/${s}/sync.json`); return true; } catch { return false; } });
  assert.ok(brani.length > 100);
  for (const s of brani) {
    const xml = leggi(`content/player/${s}/score.musicxml`);
    assert.doesNotMatch(xml, /<repeat\b|<ending\b|<segno\b|<coda\b|D\.\s?C\.|D\.\s?S\.|[Dd]a [Cc]apo|<words>\s*Fine/, s);
    const n = JSON.parse(leggi(`content/player/${s}/sync.json`)).battute.map((b) => String(b.numero));
    assert.deepEqual(n, n.map((_, i) => String(i + 1)), s);
  }
  assert.match(sezione20("da-capo").paragrafi.join(" "), /sempre scritti per esteso/);
});

test("capitolo 20: le clip degli esempi costruiti suonano nell'ordine in cui si legge, e le dinamiche della figura", () => {
  const clip = JSON.parse(leggi("content/teoria/clip/leggere-una-partitura-corale.json")).clip;
  const midi = (id) => clip[id].note.map((n) => n[2]);
  // ritornello: battute 1, 2, 3 (prima casella), 1, 2, 4 (seconda) — teoria_figure.RITORNELLO_CASELLE
  assert.deepEqual(midi("ritornello-caselle"), [72, 74, 76, 77, 74, 72, 74, 76, 77, 72]);
  // D.C. al Fine: 1-6, poi 1-3 (Fine) — teoria_figure.DA_CAPO_AL_FINE
  assert.deepEqual(midi("da-capo-al-fine"), [72, 74, 76, 74, 72, 76, 77, 79, 77, 76, 74, 72, 74, 76, 74, 72]);
  // D.S. al Coda: 1-4, poi 2-3 (dal segno ad «al Coda»), poi la coda 5-6 — teoria_figure.DAL_SEGNO_AL_CODA
  assert.deepEqual(midi("dal-segno-al-coda"), [67, 69, 71, 72, 74, 72, 71, 71, 72, 74, 74, 71, 72]);
  // p, crescendo fino al f (mi5), diminuendo fino al p (la4)
  const v = clip["dinamiche-frase"].note.map((n) => n[3]);
  assert.deepEqual([v[0], v[5], v[9], v[10]], [55, 96, 55, 55]);
  assert.ok(v[2] < v[3] && v[3] < v[4] && v[4] < v[5] && v[6] > v[7] && v[7] > v[8] && v[8] > v[9]);
  assert.equal(clip["dinamiche-frase"].note.length, 11);
  const cap = capitolo("leggere-una-partitura-corale");
  assert.match(cap.sezioni.find((s) => s.id === "dal-segno").figura.didascalia, /1-4, poi dal segno le 2-3, poi la coda, 5-6/);
});
