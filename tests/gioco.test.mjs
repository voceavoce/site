import { test } from "node:test";
import assert from "node:assert/strict";
import { giornoDa, registraGiorno, descriviScadenza, dataDaGiorno } from "../src/assets/js/gioco/giorni.js";
import { sbagliata, risolta, dovute, prossima, PASSI } from "../src/assets/js/gioco/ripasso.js";
import { MEDAGLIE, assegna } from "../src/assets/js/gioco/medaglie.js";
import { statoVuoto, sanifica, creaArchivio, capitoloVuoto, CHIAVE } from "../src/assets/js/gioco/archivio.js";
import { Sessione, mulberry32, stelleDa } from "../src/assets/js/gioco/sessione.js";
import { applicaEsito } from "../src/assets/js/gioco/esito.js";
import { codiceDa, statoDaCodice, crc16, inBase32, daBase32, ErroreCodice } from "../src/assets/js/gioco/codice.js";

// --- giorni ----------------------------------------------------------------------------------------------
test("giorni: giorno intero dal calendario locale, stabile attraverso la mezzanotte", () => {
  assert.equal(giornoDa(new Date(2026, 0, 1, 0, 5)), 0);
  assert.equal(giornoDa(new Date(2026, 0, 1, 23, 59)), 0);
  assert.equal(giornoDa(new Date(2026, 0, 2, 0, 0)), 1);
  assert.equal(giornoDa(new Date(2026, 11, 6)), 339);
  assert.equal(dataDaGiorno(339).toISOString().slice(0, 10), "2026-12-06");
});
test("giorni: la serie e' gentile (un giorno di riposo e' ammesso) e riparte senza perdite drammatiche", () => {
  let g = registraGiorno(undefined, 10);
  assert.deepEqual(g, { ultimo: 10, totali: 1, serie: 1 });
  assert.deepEqual(registraGiorno(g, 10), g); // stesso giorno: niente
  g = registraGiorno(g, 11); assert.equal(g.serie, 2);
  g = registraGiorno(g, 13); assert.equal(g.serie, 3, "un giorno di riposo non interrompe");
  g = registraGiorno(g, 17); assert.deepEqual(g, { ultimo: 17, totali: 4, serie: 1 }, "dopo una pausa lunga riparte, i giorni totali restano");
  assert.deepEqual(registraGiorno(g, 5), g, "orologio indietro: nessun cambiamento");
});
test("giorni: descrizione delle scadenze", () => {
  assert.deepEqual([0, 1, 5, -1, -3].map((d) => descriviScadenza(10 + d, 10)), ["oggi", "domani", "tra 5 giorni", "ieri", "3 giorni fa"]);
});

// --- ripasso ---------------------------------------------------------------------------------------------
test("ripasso: sbagliata -> domani; giusta al ripasso -> 3 giorni, poi 7, poi esce", () => {
  let c = capitoloVuoto();
  c = sbagliata(c, "q1", 10);
  assert.deepEqual(c.ripasso, [{ q: "q1", passo: 0, scade: 11 }]);
  assert.deepEqual(dovute(c, 10), []);
  assert.deepEqual(dovute(c, 11), ["q1"]);
  c = risolta(c, "q1", 11); assert.deepEqual(c.ripasso[0], { q: "q1", passo: 1, scade: 11 + PASSI[1] });
  c = risolta(c, "q1", 14); assert.deepEqual(c.ripasso[0], { q: "q1", passo: 2, scade: 14 + PASSI[2] });
  c = risolta(c, "q1", 21); assert.deepEqual(c.ripasso, []);
  assert.equal(risolta(c, "ignota", 1), c, "domanda non in elenco: nulla");
});
test("ripasso: un nuovo errore riparte dal primo passo e non duplica; ordine per scadenza; prossima scadenza", () => {
  let c = sbagliata(sbagliata(capitoloVuoto(), "b", 5), "a", 5);
  c = risolta(c, "a", 6);
  c = sbagliata(c, "a", 7);
  assert.equal(c.ripasso.filter((r) => r.q === "a").length, 1);
  assert.deepEqual(c.ripasso.find((r) => r.q === "a"), { q: "a", passo: 0, scade: 8 });
  assert.deepEqual(dovute(c, 8), ["b", "a"]);
  assert.equal(prossima(c, 6), 8);
  assert.equal(prossima(capitoloVuoto(), 6), null);
});

// --- sessione --------------------------------------------------------------------------------------------
const domande = (n = 12) => Array.from({ length: n }, (_, i) => ({
  id: `q${i}`, tipo: i % 2 ? "ascolto" : "scelta", livello: (i % 3) + 1, testo: `d${i}`,
  opzioni: ["a", "b", "c", "d"], giusta: i % 4, spiegazione: `s${i}`,
}));
const giocaTutto = (s, giusta) => {
  for (let c; (c = s.prossima()); ) {
    const pos = giusta ? c.ordine.indexOf(c.domanda.giusta) : (c.ordine.indexOf(c.domanda.giusta) + 1) % c.ordine.length;
    s.rispondi(pos);
  }
  return s.risultato;
};
test("sessione: 8 domande, nessuna ripetuta, riproducibile col seme", () => {
  const a = new Sessione(domande(), { rng: mulberry32(7) }), b = new Sessione(domande(), { rng: mulberry32(7) });
  const ra = giocaTutto(a, true), rb = giocaTutto(b, true);
  assert.equal(ra.totale, 8);
  assert.equal(new Set(ra.risposte.map((r) => r.q)).size, 8);
  assert.deepEqual(ra.risposte.map((r) => r.q), rb.risposte.map((r) => r.q));
  assert.equal(a.finita, true);
});
test("sessione: tutte giuste = 100% e 3 stelle; tutte sbagliate = 0 e nessuna stella; errate elencate", () => {
  const ok = giocaTutto(new Sessione(domande(), { rng: mulberry32(1) }), true);
  assert.deepEqual([ok.percento, ok.stelle, ok.errate.length], [100, 3, 0]);
  const ko = giocaTutto(new Sessione(domande(), { rng: mulberry32(1) }), false);
  assert.deepEqual([ko.percento, ko.stelle, ko.errate.length], [0, 0, 8]);
});
test("sessione: stelle dalle soglie", () => {
  assert.deepEqual([100, 99, 80, 79, 60, 59, 0].map(stelleDa), [3, 2, 2, 1, 1, 0, 0]);
});
test("sessione: adattiva, tre giuste di fila alzano il livello, due errori lo abbassano", () => {
  const s = new Sessione(domande(18), { n: 9, rng: mulberry32(3) });
  const livelli = [];
  for (let i = 0; i < 3; i++) { const c = s.prossima(); livelli.push(c.domanda.livello); s.rispondi(c.ordine.indexOf(c.domanda.giusta)); }
  assert.deepEqual(livelli, [1, 1, 1]);
  assert.equal(s.prossima().domanda.livello, 2, "dopo 3 giuste di fila il livello sale");
  let c = s.corrente;
  s.rispondi((c.ordine.indexOf(c.domanda.giusta) + 1) % 4);
  c = s.prossima(); s.rispondi((c.ordine.indexOf(c.domanda.giusta) + 1) % 4);
  assert.equal(s.prossima().domanda.livello, 1, "dopo 2 errori di fila il livello scende");
});
test("sessione: il livello di destinazione manca -> si usa il piu' vicino (piu' facile a parita')", () => {
  const solo13 = domande(12).filter((d) => d.livello !== 2);
  const s = new Sessione(solo13, { n: 8, rng: mulberry32(2) });
  for (let i = 0; i < 3; i++) { const c = s.prossima(); s.rispondi(c.ordine.indexOf(c.domanda.giusta)); }
  assert.ok([1, 3].includes(s.prossima().domanda.livello));
});
test("sessione: le opzioni si rimescolano ma la risposta giusta segue; 'fisse' le lascia come sono", () => {
  const s = new Sessione(domande(1), { rng: mulberry32(5) });
  const c = s.prossima();
  assert.deepEqual([...c.ordine].sort(), [0, 1, 2, 3]);
  const r = s.rispondi(c.ordine.indexOf(c.domanda.giusta));
  assert.equal(r.giusta, true); assert.equal(c.ordine[r.posizioneGiusta], c.domanda.giusta);
  const f = new Sessione([{ ...domande(1)[0], fisse: true }], { rng: mulberry32(5) }).prossima();
  assert.deepEqual(f.ordine, [0, 1, 2, 3]);
});
test("sessione: ripasso = solo gli id dati, nell'ordine dato, senza adattamento", () => {
  const s = new Sessione(domande(), { ids: ["q5", "q2", "inesistente"] });
  assert.equal(s.totale, 2);
  assert.deepEqual([s.prossima().domanda.id], ["q5"]); s.rispondi(0);
  assert.equal(s.prossima().domanda.id, "q2");
});
test("sessione: risposte fuori dalle opzioni o senza domanda sono errori, non risposte", () => {
  const s = new Sessione(domande());
  assert.throws(() => s.rispondi(0));
  s.prossima();
  assert.throws(() => s.rispondi(9));
});

// --- esito, medaglie ---------------------------------------------------------------------------------------
test("esito: quiz perfetto -> stelle, tentativi, medaglie 'primo-passo' e 'tre-stelle'", () => {
  const r = giocaTutto(new Sessione(domande(), { rng: mulberry32(1) }), true);
  const { stato, nuove } = applicaEsito(statoVuoto(), "intervalli", r, "quiz", 10);
  assert.equal(stato.capitoli.intervalli.stelle, 3);
  assert.equal(stato.capitoli.intervalli.tentativi, 1);
  assert.deepEqual(stato.giorni, { ultimo: 10, totali: 1, serie: 1 });
  assert.ok(nuove.includes("primo-passo") && nuove.includes("tre-stelle"));
  assert.deepEqual(assegna(stato).nuove, [], "idempotente");
});
test("esito: gli errori finiscono nel ripasso, il ripasso fatto da' la medaglia e fa avanzare", () => {
  const r = giocaTutto(new Sessione(domande(), { rng: mulberry32(1) }), false);
  let { stato } = applicaEsito(statoVuoto(), "intervalli", r, "quiz", 10);
  assert.equal(stato.capitoli.intervalli.ripasso.length, 8);
  assert.equal(stato.capitoli.intervalli.stelle, 0);
  assert.equal(stato.contatori.ascoltoMigliore, 0);
  const ids = dovute(stato.capitoli.intervalli, 11);
  assert.equal(ids.length, 8);
  const rip = giocaTutto(new Sessione(domande(), { ids }), true);
  const out = applicaEsito(stato, "intervalli", rip, "ripasso", 11);
  assert.ok(out.nuove.includes("ripasso-fatto"));
  assert.ok(out.stato.capitoli.intervalli.ripasso.every((x) => x.passo === 1 && x.scade === 14));
  assert.equal(out.stato.capitoli.intervalli.tentativi, 1, "il ripasso non conta come tentativo");
});
test("esito: 'orecchio fino' = 3 domande d'ascolto giuste nello STESSO quiz; il record non scende", () => {
  const ascolto = Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, tipo: "ascolto", livello: 1, testo: "", opzioni: ["x", "y"], giusta: 0, spiegazione: "" }));
  const gioca = (stato, quante, esatte) => {
    const s = new Sessione(ascolto, { n: quante, rng: mulberry32(9) });
    for (let c, k = 0; (c = s.prossima()); k++) s.rispondi(k < esatte ? c.ordine.indexOf(0) : c.ordine.indexOf(1));
    return applicaEsito(stato, "intervalli", s.risultato, "quiz", 1).stato;
  };
  let s = gioca(statoVuoto(), 4, 2);
  assert.equal(s.contatori.ascoltoMigliore, 2); assert.ok(!s.medaglie.includes("orecchio-fino"));
  s = gioca(s, 4, 3);
  assert.equal(s.contatori.ascoltoMigliore, 3); assert.ok(s.medaglie.includes("orecchio-fino"));
  s = gioca(s, 4, 0);
  assert.equal(s.contatori.ascoltoMigliore, 3, "un quiz peggiore non abbassa il record");
});
test("medaglie: ordine = contratto del codice (non si riordina) e costanza a 3 giorni", () => {
  assert.deepEqual(MEDAGLIE.map((m) => m.id), ["primo-passo", "orecchio-fino", "tre-stelle", "costanza", "ripasso-fatto"]);
  const s = { ...statoVuoto(), giorni: { ultimo: 5, totali: 3, serie: 1 } };
  assert.deepEqual(assegna(s).nuove, ["costanza"]);
});

// --- archivio --------------------------------------------------------------------------------------------
const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }; };
test("archivio: salva e rilegge; senza storage lavora in memoria e lo dichiara", () => {
  const st = memoria();
  const a = creaArchivio(st);
  const s = a.carica(); s.medaglie.push("costanza"); a.salva(s);
  assert.ok(st.m.get(CHIAVE).includes("costanza"));
  assert.deepEqual(creaArchivio(st).carica().medaglie, ["costanza"]);
  const senza = creaArchivio(null);
  assert.equal(senza.persistente, false);
  senza.salva({ ...statoVuoto(), medaglie: ["costanza"] });
  assert.deepEqual(senza.carica().medaglie, ["costanza"]);
});
test("archivio: dati corrotti o ostili diventano uno stato valido, mai un'eccezione", () => {
  const st = memoria(); st.setItem(CHIAVE, "{non json");
  assert.deepEqual(creaArchivio(st).carica(), statoVuoto());
  const s = sanifica({ medaglie: ["costanza", "<img>", "costanza"], giorni: { ultimo: -5, totali: 9999, serie: "x" }, capitoli: { "Maiusc": {}, ok: { stelle: 99, ripasso: [{ q: "a b", passo: 1, scade: 1 }, { q: "bene", passo: 7, scade: 3 }] }, __proto__: { x: 1 } } });
  assert.deepEqual(s.medaglie, ["costanza"]);
  assert.deepEqual(s.giorni, { ultimo: 0, totali: 255, serie: 0 });
  assert.deepEqual(Object.keys(s.capitoli), ["ok"]);
  assert.equal(s.capitoli.ok.stelle, 3);
  assert.deepEqual(s.capitoli.ok.ripasso, [{ q: "bene", passo: 2, scade: 3 }]);
  assert.deepEqual(sanifica(null), statoVuoto());
  const piena = { setItem() { throw new Error("quota"); }, getItem() { return null; } };
  const a = creaArchivio(piena); a.salva(statoVuoto());
  assert.equal(a.persistente, false);
});

// --- codice di recupero ----------------------------------------------------------------------------------
const REG = [{ id: "intervalli", domande: ["q0", "q1", "q2", "q3", "q4", "q5"] }, { id: "ritmo", domande: ["r0", "r1"] }];
const statoPieno = () => ({
  ...statoVuoto(), medaglie: ["primo-passo", "tre-stelle", "ripasso-fatto"],
  giorni: { ultimo: 339, totali: 4, serie: 2 }, contatori: { ascoltoMigliore: 6, ripassiFatti: 2 },
  capitoli: { intervalli: { stelle: 2, tentativi: 3, migliore: 88, ripasso: [{ q: "q1", passo: 0, scade: 340 }, { q: "q4", passo: 2, scade: 350 }] }, ritmo: { stelle: 1, tentativi: 1, migliore: 60, ripasso: [] } },
});
test("codice: base32 e CRC16 (valore noto: '123456789' = 0x29B1)", () => {
  assert.equal(crc16(new TextEncoder().encode("123456789")), 0x29b1);
  for (const n of [1, 2, 3, 5, 11, 40]) {
    const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255);
    assert.deepEqual([...daBase32(inBase32(b))], [...b]);
  }
});
test("codice: andata e ritorno identici, anche vuoto e con registro piu' grande", () => {
  const s = statoPieno();
  assert.deepEqual(statoDaCodice(codiceDa(s, REG), REG), s);
  assert.deepEqual(statoDaCodice(codiceDa(statoVuoto(), REG), REG), statoVuoto());
  const piuGrande = [...REG, { id: "nuovo", domande: ["n0"] }];
  assert.deepEqual(statoDaCodice(codiceDa(s, REG), piuGrande), s, "capitoli aggiunti in fondo non rompono i codici vecchi");
});
test("codice: lunghezza e formato (misura per il piano dell'app)", () => {
  const c = codiceDa(statoPieno(), REG);
  assert.match(c, /^([0-9A-Z]{4}-)*[0-9A-Z]{1,4}$/);
  assert.ok(!/[ILOU]/.test(c));
  assert.ok(c.replace(/-/g, "").length <= 64, `codice troppo lungo: ${c.length}`);
  assert.ok(codiceDa(statoVuoto(), REG).replace(/-/g, "").length <= 24);
});
test("codice: tollera minuscole, spazi, O/0 e I/L/1; rifiuta un errore di battitura", () => {
  const s = statoPieno(), c = codiceDa(s, REG);
  assert.deepEqual(statoDaCodice(c.toLowerCase().replace(/-/g, "  "), REG), s);
  const rotto = c.replace(/^(.)/, (m) => (m === "7" ? "8" : "7"));
  assert.throws(() => statoDaCodice(rotto, REG), (e) => e instanceof ErroreCodice && ["controllo", "versione"].includes(e.motivo));
  assert.throws(() => statoDaCodice("ABC", REG), ErroreCodice);
  assert.throws(() => statoDaCodice("????-????-????-????", REG), (e) => e.motivo === "carattere");
  assert.throws(() => statoDaCodice("", REG), ErroreCodice);
});
test("codice: un codice con id di domande sconosciuti non genera ripassi fantasma", () => {
  const c = codiceDa(statoPieno(), REG);
  const ridotto = [{ id: "intervalli", domande: ["q0"] }, REG[1]];
  const s = statoDaCodice(c, ridotto);
  assert.deepEqual(s.capitoli.intervalli.ripasso, []);
});

// --- contenuto: il capitolo vero e la validazione -----------------------------------------------------------
import { caricaTeoria, problemiCapitolo, problemiClip } from "../src/_lib/teoria.js";
import { readFileSync } from "node:fs";
const radice = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
test("teoria: il capitolo spedito e' valido (clip esistenti, risposte dentro le opzioni, tutti e tre i livelli)", () => {
  const t = caricaTeoria(`${radice}content/teoria`, `${radice}src/static`);
  assert.ok(t.capitoli.length >= 1);
  const c = t.capitoli.find((x) => x.id === "intervalli");
  assert.equal(c.stato_revisione, "pubblicato", "pubblicato su richiesta dell'utente (7/12/2026): indicizzato e in sitemap");
  assert.deepEqual(t.registro.find((r) => r.id === "intervalli").domande, c.domande.map((d) => d.id));
  assert.ok(c.domande.filter((d) => d.tipo === "ascolto").length >= 5);
});
test("teoria: la validazione scova i difetti", () => {
  const base = JSON.parse(readFileSync(new URL("../content/teoria/intervalli.json", import.meta.url), "utf8"));
  assert.deepEqual(problemiCapitolo(base), []);
  const rotto = structuredClone(base);
  rotto.domande[0].giusta = 9;
  rotto.domande[1].id = rotto.domande[2].id;
  rotto.domande[3].clip = ["non-esiste"];
  rotto.stato_revisione = "boh";
  const p = problemiCapitolo(rotto, (id) => id !== "non-esiste");
  assert.ok(p.some((x) => x.includes("fuori dalle opzioni")) && p.some((x) => x.includes("doppio")) && p.some((x) => x.includes("inesistente")) && p.some((x) => x.includes("stato_revisione")));
  const corto = { ...base, domande: base.domande.slice(0, 3) };
  assert.ok(problemiCapitolo(corto).some((x) => x.includes("almeno 8")));
});

// --- ascolto: strumenti del sito, MP3 solo ripiego ------------------------------------------------------------
import { leggiModo, partiDaClip, fineAttesaMs, eventiTastiera, MODO_PREDEFINITO } from "../src/assets/js/gioco/audio.js";
test("audio: si suona con gli strumenti; solo ?suono=mp3 forza l'MP3 (prova del ripiego)", () => {
  assert.equal(MODO_PREDEFINITO, "strumenti");
  assert.equal(leggiModo(""), "strumenti");
  assert.equal(leggiModo("?suono=mp3"), "mp3");
  assert.equal(leggiModo("?suono=strumenti"), "strumenti");
  assert.equal(leggiModo("?suono=boh&x=1"), "strumenti", "valore sconosciuto: si ignora");
});
test("audio: una clip diventa la parte per il Synth del player (note in ms, durata in secondi)", () => {
  const clip = { note: [[0, 1000, 60], [1000, 1600, 67]], durata_ms: 2950 };
  const { parti, durata } = partiDaClip(clip);
  assert.deepEqual(parti, [{ chiave: "clip", notes: clip.note }]);
  assert.equal(durata, 2.95);
  assert.equal(fineAttesaMs(clip), 3300);
});
test("audio: i tasti si accendono e spengono con le note", () => {
  assert.deepEqual(eventiTastiera([[0, 1000, 60], [1000, 1600, 67]]), [{ midi: 60, onMs: 0, offMs: 1000 }, { midi: 67, onMs: 1000, offMs: 2600 }]);
  assert.deepEqual(eventiTastiera([[0, 2200, 60], [0, 2200, 66]]).map((e) => [e.onMs, e.offMs]), [[0, 2200], [0, 2200]], "insieme: stesso istante");
});

// --- tastiera di pianoforte (SVG generato al build) -------------------------------------------------------------
import { nomeNota, eNero, estensione, disposizione, descriviClip, didascalia, tastieraHtml } from "../src/assets/js/gioco/tastiera.js";
test("tastiera: nomi italiani delle note, ottava scientifica (do centrale = Do4)", () => {
  assert.equal(nomeNota(60), "Do4");
  assert.equal(nomeNota(61), "Do♯4");
  assert.equal(nomeNota(69), "La4");
  assert.equal(nomeNota(72), "Do5");
  assert.equal(nomeNota(59), "Si3");
  assert.deepEqual([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71].filter(eNero), [61, 63, 66, 68, 70]);
});
test("tastiera: l'estensione va da Do a Do e contiene sempre tutte le note", () => {
  assert.deepEqual(estensione([60, 67]), { lo: 60, hi: 72 });
  assert.deepEqual(estensione([72, 65]), { lo: 60, hi: 72 }, "do5 e fa4: il Do5 e' il tasto piu' alto");
  assert.deepEqual(estensione([60, 73]), { lo: 60, hi: 84 }, "oltre il Do5: servono due ottave");
  assert.deepEqual(estensione([60]), { lo: 60, hi: 72 });
  assert.deepEqual(estensione([60, 72]), { lo: 60, hi: 72 });
  assert.deepEqual(estensione([48, 84]), { lo: 48, hi: 84 });
});
test("tastiera: 8 tasti bianchi e 5 neri in un'ottava, i neri a cavallo dei bianchi", () => {
  const { tasti, larghezza } = disposizione(60, 72);
  assert.equal(tasti.filter((t) => !t.nero).length, 8);
  assert.equal(tasti.filter((t) => t.nero).length, 5);
  assert.equal(larghezza, 8 * 28);
  const doDiesis = tasti.find((t) => t.midi === 61);
  assert.equal(doDiesis.x + doDiesis.w / 2, 28, "il nero sta sul confine tra Do e Re");
  assert.ok(tasti.findIndex((t) => t.nero) > tasti.findIndex((t) => t.midi === 72), "i neri si disegnano sopra i bianchi");
});
test("tastiera: didascalia a parole per salita, discesa, insieme e nota sola", () => {
  assert.equal(didascalia([[0, 1000, 60], [1000, 1600, 67]]), "Do4 → Sol4 · sale di 7 semitoni");
  assert.equal(didascalia([[0, 1000, 72], [1000, 1600, 65]]), "Do5 → Fa4 · scende di 7 semitoni");
  assert.equal(didascalia([[0, 2200, 60], [0, 2200, 66]]), "Do4 + Fa♯4 suonate insieme · 6 semitoni");
  assert.equal(didascalia([[0, 1000, 60], [1000, 1600, 61]]), "Do4 → Do♯4 · sale di 1 semitono");
  assert.equal(didascalia([[0, 1600, 60]]), "Do4: la nota di riferimento");
});
test("tastiera: numeri per le note una dopo l'altra, niente numeri per quelle insieme", () => {
  const mel = descriviClip([[0, 1000, 60], [1000, 1600, 67]]);
  assert.equal(mel.insieme, false);
  assert.deepEqual([...mel.numeri], [[60, 1], [67, 2]]);
  const arm = descriviClip([[0, 2200, 60], [0, 2200, 66]]);
  assert.equal(arm.insieme, true);
  assert.equal(arm.numeri.size, 0);
  assert.equal(arm.semitoni, 6);
});
test("tastiera: l'HTML evidenzia le note giuste, si presenta con didascalia e non si fida dell'id", () => {
  const h = tastieraHtml([[0, 1000, 60], [1000, 1600, 67]], "mel-su-quinta");
  assert.ok(h.startsWith('<figure class="tastiera" data-clip="mel-su-quinta">'));
  assert.equal((h.match(/class="tasto tasto--(bianco|nero) tasto--nota"/g) || []).length, 2);
  assert.ok(h.includes('data-midi="60"') && h.includes('data-midi="67"'));
  assert.ok(h.includes("aria-hidden") && h.includes("<figcaption"));
  assert.ok(h.includes(">1</text>") && h.includes(">2</text>"));
  assert.equal(tastieraHtml([], "x"), "");
  const strano = tastieraHtml([[0, 1000, 60]], '"><script>x</script>');
  assert.ok(!strano.includes("<script>"));
});
test("tastiera: tutte le clip del capitolo si disegnano, con le note dentro l'estensione", () => {
  const t = caricaTeoria(`${radice}content/teoria`, `${radice}src/static`);
  for (const [id, c] of Object.entries(t.clip.clip)) {
    const h = tastieraHtml(c.note, id);
    const distinte = new Set(c.note.map((n) => n[2])).size;
    assert.equal((h.match(/ tasto--nota"/g) || []).length, distinte, `${id}: tasti evidenziati`);
  }
});
test("clip: ogni clip citata dal capitolo ha le note, e sono valide", () => {
  const t = caricaTeoria(`${radice}content/teoria`, `${radice}src/static`);
  const c = t.capitoli.find((x) => x.id === "intervalli");
  const usate = new Set([...c.sezioni.flatMap((x) => (x.clip || []).map((k) => k.id)), ...c.domande.flatMap((d) => d.clip || [])]);
  assert.ok(usate.size >= 10);
  for (const id of usate) assert.ok(t.clip.clip[id], `mancano le note di ${id}`);
  assert.deepEqual(problemiClip(t.clip), []);
  // la quinta salendo: do4 per 1 s, poi sol4
  assert.deepEqual(t.clip.clip["mel-su-quinta"].note.map((n) => n[2]), [60, 67]);
});
test("clip: la validazione delle note scova i difetti", () => {
  const ok = { schema: 1, clip: { a: { note: [[0, 1000, 60], [1000, 500, 67]], durata_ms: 1900 } } };
  assert.deepEqual(problemiClip(ok), []);
  const male = (clip) => problemiClip({ schema: 1, clip: { a: clip } });
  assert.ok(male({ note: [], durata_ms: 10 }).some((x) => x.includes("nessuna nota")));
  assert.ok(male({ note: [[0, 1000, 20]], durata_ms: 2000 }).some((x) => x.includes("nota non valida")));
  assert.ok(male({ note: [[0, 1000.5, 60]], durata_ms: 2000 }).some((x) => x.includes("nota non valida")));
  assert.ok(male({ note: [[500, 100, 60], [0, 100, 62]], durata_ms: 2000 }).some((x) => x.includes("in ordine")));
  assert.ok(male({ note: [[0, 1000, 60]], durata_ms: 900 }).some((x) => x.includes("durata_ms")));
  assert.ok(problemiClip({ schema: 2, clip: {} }).length === 1);
  const base = JSON.parse(readFileSync(new URL("../content/teoria/intervalli.json", import.meta.url), "utf8"));
  assert.ok(problemiCapitolo(base, () => true, (id) => id !== "mel-su-quinta").some((x) => x.includes("senza note")));
});

// --- «Nel repertorio»: brano, voce, battuta e collegamenti calcolati a build --------------------------------------------
import { problemiRepertorio, momentoVideo, orologio, collegamentiRepertorio, cercaBranoSuDisco } from "../src/_lib/teoria.js";
const SYNC_AVE = JSON.parse(readFileSync(new URL("../content/player/ave-verum-corpus-mozart/sync.json", import.meta.url), "utf8"));
const BRANO_AVE = JSON.parse(readFileSync(new URL("../content/generated/brani/ave-verum-corpus-mozart.json", import.meta.url), "utf8"));
test("repertorio: il capitolo spedito punta all'Ave verum, tenore, battuta 32 (e il testo non cambia)", () => {
  const base = JSON.parse(readFileSync(new URL("../content/teoria/intervalli.json", import.meta.url), "utf8"));
  const r = base.sezioni.find((s) => s.id === "difficili").repertorio;
  assert.deepEqual({ brano: r.brano, voce: r.voce, battuta: r.battuta }, { brano: "ave-verum-corpus-mozart", voce: "T", battuta: 32 });
  assert.match(r.testo, /^Nell'Ave verum corpus di Mozart \(K\. 618\), alla battuta 32/);
  assert.deepEqual(problemiCapitolo(base, () => true, () => true, cercaBranoSuDisco(`${radice}content`)), []);
});
test("repertorio: la validazione scova slug, voce e battuta sbagliati con messaggi chiari", () => {
  const cerca = cercaBranoSuDisco(`${radice}content`);
  const p = (r) => { const out = []; problemiRepertorio({ titolo: "x", testo: "y", ...r }, (m) => out.push(m), cerca); return out; };
  assert.deepEqual(p({}), [], "senza brano e' solo testo");
  assert.deepEqual(p({ brano: "ave-verum-corpus-mozart", voce: "T", battuta: 32 }), []);
  assert.match(p({ brano: "non-esiste-davvero", voce: "T", battuta: 1 })[0], /non e' nel catalogo/);
  assert.match(p({ brano: "ave-verum-corpus-mozart", voce: "Q", battuta: 32 })[0], /voce Q inesistente \(voci: S, A, T, B\)/);
  assert.match(p({ brano: "ave-verum-corpus-mozart", voce: "T", battuta: 999 })[0], /battuta 999 assente nel sync\.json/);
  assert.match(p({ brano: "ave-verum-corpus-mozart", voce: "T", battuta: "32" })[0], /numero intero/);
  assert.match(p({ brano: "Ave Verum!", voce: "T", battuta: 3 })[0], /slug non valido/);
  assert.match(p({ voce: "T" })[0], /solo con «brano»/);
  // e dentro il capitolo l'errore dice la sezione
  const base = JSON.parse(readFileSync(new URL("../content/teoria/intervalli.json", import.meta.url), "utf8"));
  base.sezioni.find((s) => s.id === "difficili").repertorio.battuta = 0;
  assert.ok(problemiCapitolo(base, () => true, () => true, cerca).some((x) => x.startsWith("intervalli: sezione difficili, repertorio: brano ave-verum-corpus-mozart:")));
});
test("repertorio: il secondo del video nel capitolo FULL TEMPO (verificato sul video vero dell'Ave verum, tenore)", () => {
  const tenore = BRANO_AVE.voci.find((v) => v.voce === "T");
  const m = momentoVideo(tenore.capitoli, SYNC_AVE, 32);
  // 565 (inizio FULL TEMPO) + 4 (card) - 0,5 (lead-in tolto nel montaggio) + 103,833 (battuta 32 nel sync) = 672,33 s
  assert.ok(Math.abs(m.battutaSec - 672.333) < 0.01, String(m.battutaSec));
  assert.equal(m.esatto, true, "il capitolo dura card + brano: nessun count-in");
  assert.equal(m.sec, 669, "si apre 3 s prima, per sentire arrivare il passaggio");
  assert.equal(orologio(m.sec), "11:09");
  assert.equal(orologio(3723), "1:02:03");
  // capitolo che non torna (count-in o montaggio diverso): «circa», con piu' anticipo
  const strano = tenore.capitoli.map((c) => (c.titolo.startsWith("IN PAIRS") ? { ...c, sec: c.sec + 6 } : c));
  const c = momentoVideo(strano, SYNC_AVE, 32);
  assert.equal(c.esatto, false);
  assert.equal(c.sec, 667);
  assert.equal(momentoVideo(tenore.capitoli, SYNC_AVE, 999), null);
  assert.equal(momentoVideo(tenore.capitoli.filter((x) => !x.titolo.startsWith("FULL TEMPO")), SYNC_AVE, 32), null);
});
test("repertorio: i collegamenti compaiono solo per cio' che e' pubblico", () => {
  const url = (sez, slug) => `/${sez}/${slug}/`;
  const r = { brano: "ave-verum-corpus-mozart", voce: "T", battuta: 32 };
  const capitoli = BRANO_AVE.voci.find((v) => v.voce === "T").capitoli.map((c) => ({ sec: c.sec, label: c.titolo }));
  const uscito = { ...BRANO_AVE, noindex: false, voci: [{ voce: "T", video_id: "9g4Q_z70w0c", capitoli }], vociInArrivo: [] };
  const mozart = { "wolfgang-amadeus-mozart": [uscito, { slug: "jubilate-deo-mozart", noindex: false }, { slug: "x-mozart", noindex: true }] };
  const l = collegamentiRepertorio(r, { piece: uscito, sync: SYNC_AVE, playerLinked: true, perCompositore: mozart, url });
  assert.equal(l.video.url, "https://www.youtube.com/watch?v=9g4Q_z70w0c&t=669s");
  assert.equal(l.player, "/study/ave-verum-corpus-mozart/?battuta=32&voce=T");
  assert.equal(l.brano, "/pieces/ave-verum-corpus-mozart/");
  assert.equal(l.inArrivo, null);
  assert.deepEqual(l.altri, { url: "/composers/wolfgang-amadeus-mozart/", nome: "Mozart", n: 1 });
  // video ancora programmato: niente link a YouTube ne' alla scheda, solo la data; player solo se collegabile
  const programmato = { ...BRANO_AVE, noindex: true, voci: [], vociInArrivo: [{ voce: "T", pubblica_dal: "2026-12-29T15:30:00Z" }] };
  const p = collegamentiRepertorio(r, { piece: programmato, sync: SYNC_AVE, playerLinked: false, url });
  assert.deepEqual([p.video, p.player, p.brano, p.altri, p.inArrivo], [null, null, null, null, "2026-12-29T15:30:00Z"]);
  assert.equal(collegamentiRepertorio(r, { piece: undefined, url }), null);
});

// --- piu' capitoli: MP3 per pacchetto, ordine, precedente/successivo, prerequisiti -----------------------------------
import { percorsoMp3, unisciClip, collegaCapitoli, problemiIndice, problemiNomiClip, urlCapitolo } from "../src/_lib/teoria.js";
import { mp3Di } from "../src/assets/js/gioco/audio.js";
import { existsSync } from "node:fs";
test("capitoli: l'MP3 di una clip sta nella cartella del suo pacchetto (gli indirizzi del capitolo 8 non cambiano)", () => {
  assert.equal(percorsoMp3("intervalli", "mel-su-quinta"), "/teoria/audio/intervalli/mel-su-quinta.mp3");
  const { clip, problemi } = unisciClip([
    { nome: "intervalli.json", dati: { schema: 1, clip: { a: { note: [[0, 100, 60]], durata_ms: 200 } } } },
    { nome: "scala-maggiore.json", dati: { schema: 1, clip: { b: { note: [[0, 100, 62]], durata_ms: 200 } } } },
  ]);
  assert.deepEqual(problemi, []);
  assert.equal(clip.a.mp3, "/teoria/audio/intervalli/a.mp3");
  assert.equal(clip.b.mp3, "/teoria/audio/scala-maggiore/b.mp3");
  assert.deepEqual(clip.b.note, [[0, 100, 62]]);
  assert.equal(mp3Di(clip, "b"), "/teoria/audio/scala-maggiore/b.mp3");
  assert.equal(mp3Di(clip, "manca"), "");
  const doppia = unisciClip([{ nome: "x.json", dati: { clip: { a: {} } } }, { nome: "y.json", dati: { clip: { a: {} } } }]);
  assert.match(doppia.problemi[0], /clip a: doppia \(x e y\)/);
});
test("capitoli: ogni clip spedita ha il suo MP3 sul disco e le note; il capitolo 8 resta su /teoria/audio/intervalli/", () => {
  const t = caricaTeoria(`${radice}content/teoria`, `${radice}src/static`);
  for (const [id, c] of Object.entries(t.clip.clip)) {
    assert.ok(existsSync(`${radice}src/static${c.mp3}`), `manca l'MP3 di ${id}: ${c.mp3}`);
    assert.ok(c.note.length > 0);
  }
  assert.equal(t.clip.clip["mel-su-quinta"].mp3, "/teoria/audio/intervalli/mel-su-quinta.mp3");
  for (const c of t.capitoli) {
    const usate = [...c.sezioni.flatMap((s) => (s.clip || []).map((k) => k.id)), ...c.domande.flatMap((d) => d.clip || [])];
    for (const id of usate) assert.ok(t.clip.clip[id], `${c.id}: clip ${id} senza pacchetto`);
    for (const d of c.domande) assert.ok(Number.isInteger(d.giusta) && d.giusta >= 0 && d.giusta < d.opzioni.length, `${c.id}/${d.id}`);
  }
});
test("capitoli: ordine per numero, precedente/successivo e prerequisiti risolti", () => {
  const cap = (id, ordine, extra = {}) => ({ id, ordine, titolo: id.toUpperCase(), ...extra });
  const out = collegaCapitoli([cap("otto", 8, { prerequisiti: ["sette"] }), cap("sei", 6), cap("sette", 7, { prerequisiti: ["sei"] })]);
  assert.deepEqual(out.map((c) => c.id), ["sei", "sette", "otto"]);
  assert.equal(out[0].precedente, null);
  assert.deepEqual(out[0].successivo, { id: "sette", titolo: "SETTE", ordine: 7, url: "/teoria/sette/" });
  assert.deepEqual([out[1].precedente.id, out[1].successivo.id], ["sei", "otto"]);
  assert.equal(out[2].successivo, null);
  assert.deepEqual(out[2].prima, [{ id: "sette", titolo: "SETTE", ordine: 7, url: "/teoria/sette/" }]);
  assert.deepEqual(out[0].prima, []);
  assert.equal(out[1].url, urlCapitolo("sette"));
  assert.deepEqual(problemiIndice(out), []);
  const male = problemiIndice([cap("a", 6), cap("b", 6), cap("c", 0), cap("d", 9, { prerequisiti: ["zzz"] }), cap("e", 2, { prerequisiti: ["a"] })]);
  assert.ok(male.some((x) => x.includes("b: ordine 6 doppio")));
  assert.ok(male.some((x) => x.includes("c: «ordine»")));
  assert.ok(male.some((x) => x.includes("prerequisito zzz inesistente")));
  assert.ok(male.some((x) => x.includes("prerequisito a deve venire prima")));
});
test("capitoli: i capitoli spediti sono in ordine, collegati e senza buchi nella catena", () => {
  const t = caricaTeoria(`${radice}content/teoria`, `${radice}src/static`);
  const ordini = t.capitoli.map((c) => c.ordine);
  assert.deepEqual(ordini, [...ordini].sort((a, b) => a - b));
  t.capitoli.forEach((c, i) => {
    assert.equal(c.precedente?.id ?? null, t.capitoli[i - 1]?.id ?? null);
    assert.equal(c.successivo?.id ?? null, t.capitoli[i + 1]?.id ?? null);
  });
  assert.deepEqual(t.registro.map((r) => r.id), t.capitoli.map((c) => c.id));
});
test("tastiera: i nomi scritti nel capitolo sostituiscono quelli del tasto (Re♭ non e' Do♯), uno per nota", () => {
  const note = [[0, 1000, 62], [1000, 1600, 61]];
  assert.equal(didascalia(note), "Re4 → Do♯4 · scende di 1 semitono");
  assert.equal(didascalia(note, ["Re4", "Re♭4"]), "Re4 → Re♭4 · scende di 1 semitono");
  assert.match(tastieraHtml(note, "x", ["Re4", "Re♭4"]), /<figcaption class="tastiera__nota">Re4 → Re♭4 · scende di 1 semitono<\/figcaption>/);
  const clip = { x: { note } };
  const cap = (nomi) => ({ id: "c", sezioni: [{ id: "s", clip: [{ id: "x", nomi }] }] });
  assert.deepEqual(problemiNomiClip(cap(["Re4", "Re♭4"]), clip), []);
  assert.deepEqual(problemiNomiClip({ id: "c", sezioni: [{ id: "s", clip: [{ id: "x" }] }] }, clip), []);
  assert.match(problemiNomiClip(cap(["Re4"]), clip)[0], /un nome breve per ogni nota \(2\)/);
  assert.equal(problemiNomiClip(cap("Re4"), clip).length, 1);
});
test("capitoli: 1-8 in fila; prerequisiti come nel piano (2 e 3 dopo l'1, il 4 dopo il 3, il 5 dopo il 4, il 6 dopo il 2, il 7 dopo il 6, l'8 dopo il 7)", () => {
  const t = caricaTeoria(`${radice}content/teoria`, `${radice}src/static`);
  const per = Object.fromEntries(t.capitoli.map((c) => [c.id, c]));
  assert.deepEqual(["alto-basso-lungo-corto", "rigo-e-chiavi", "pulsazione-e-metro", "figure-e-pause", "punto-legatura-corona", "toni-semitoni-alterazioni", "scala-maggiore", "intervalli"].map((id) => per[id].ordine), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(per["alto-basso-lungo-corto"].prima, []);
  assert.deepEqual(per["rigo-e-chiavi"].prima.map((p) => p.id), ["alto-basso-lungo-corto"]);
  assert.deepEqual(per["pulsazione-e-metro"].prima.map((p) => p.id), ["alto-basso-lungo-corto"]);
  assert.deepEqual(per["figure-e-pause"].prima.map((p) => p.id), ["pulsazione-e-metro"]);
  assert.deepEqual(per["punto-legatura-corona"].prima.map((p) => p.id), ["figure-e-pause"]);
  assert.deepEqual(per["toni-semitoni-alterazioni"].prima.map((p) => p.id), ["rigo-e-chiavi"]);
  // dal 3 al 4, dal 4 al 5, dal 5 al 6: nessun salto, e l'indice non dice piu' «in preparazione»
  assert.equal(per["pulsazione-e-metro"].successivo.url, "/teoria/figure-e-pause/");
  assert.equal(per["figure-e-pause"].precedente.url, "/teoria/pulsazione-e-metro/");
  assert.equal(per["figure-e-pause"].successivo.url, "/teoria/punto-legatura-corona/");
  assert.equal(per["punto-legatura-corona"].successivo.url, "/teoria/toni-semitoni-alterazioni/");
  assert.equal(per["toni-semitoni-alterazioni"].precedente.url, "/teoria/punto-legatura-corona/");
  assert.deepEqual(t.mancanti, []);
  assert.deepEqual(per["scala-maggiore"].prima.map((p) => p.id), ["toni-semitoni-alterazioni"]);
  assert.deepEqual(per.intervalli.prima.map((p) => p.id), ["scala-maggiore"]);
  assert.equal(per["scala-maggiore"].precedente.url, "/teoria/toni-semitoni-alterazioni/");
  assert.equal(per["scala-maggiore"].successivo.url, "/teoria/intervalli/");
  for (const c of t.capitoli) assert.ok(c.domande.length >= 8 && [1, 2, 3].every((l) => c.domande.some((d) => d.livello === l)), c.id);
});

// --- capitoli 1-3: figure, strumenti, velocita', guardie sul contenuto (07/12/2026) -------------------------------------
import { problemiFigura, percorsoFigura, misuraSvg, testiSvg, paroleSenzaAlt, capitoliMancanti, stringhe, SEGNAPOSTO } from "../src/_lib/teoria.js";
import { strumentoDi } from "../src/assets/js/gioco/audio.js";
import { readdirSync, statSync } from "node:fs";
const TEORIA = () => caricaTeoria(`${radice}content/teoria`, `${radice}src/static`);
const capitoloSpedito = (id) => JSON.parse(readFileSync(new URL(`../content/teoria/${id}.json`, import.meta.url), "utf8"));
const idCapitoli = () => readdirSync(new URL("../content/teoria/", import.meta.url)).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5));

test("capitoli spediti: ognuno valido da solo, con le figure sul disco (SVG con rigo e note, testo solo nelle sillabe e nei segni) e alt descrittivi", () => {
  const t = TEORIA();
  assert.deepEqual(t.capitoli.map((c) => c.id).sort(), idCapitoli().sort(), "ogni file di content/teoria e' un capitolo");
  for (const c of t.capitoli) {
    for (const s of c.sezioni.filter((x) => x.figura)) {
      const f = s.figura;
      assert.equal(f.src, percorsoFigura(c.id, f.id));
      const svg = readFileSync(`${radice}src/static${f.src}`, "utf8");
      assert.deepEqual(misuraSvg(svg), { larghezza: f.larghezza, altezza: f.altezza }, `${c.id}/${f.id}`);
      assert.ok(f.alt.length >= 40 && f.didascalia.length >= 20 && f.alt !== f.didascalia, `${c.id}/${f.id}: alt e didascalia`);
    }
  }
  // le figure arrivano dove servono: capitolo 2 (rigo e chiavi), 3 (battuta e tempi), 4 (figure e pause), 5 (punto, legature,
  // corona); il capitolo 1 parte dal suono
  const n = (id) => t.capitoli.find((c) => c.id === id).sezioni.filter((s) => s.figura).length;
  assert.deepEqual([n("alto-basso-lungo-corto"), n("rigo-e-chiavi") >= 5, n("pulsazione-e-metro") >= 3, n("figure-e-pause") >= 5, n("punto-legatura-corona") >= 6], [0, true, true, true, true]);
});

test("capitoli spediti: ogni MP3 citato esiste e non e' vuoto; ogni figura sul disco e' citata da un capitolo", () => {
  const t = TEORIA();
  for (const c of t.capitoli) {
    for (const id of [...c.sezioni.flatMap((s) => (s.clip || []).map((k) => k.id)), ...c.domande.flatMap((d) => d.clip || [])]) {
      assert.ok(statSync(`${radice}src/static${t.clip.clip[id].mp3}`).size > 1000, `${c.id}: MP3 di ${id}`);
    }
  }
  const citate = new Set(t.capitoli.flatMap((c) => c.sezioni.filter((s) => s.figura).map((s) => s.figura.src)));
  for (const cap of readdirSync(`${radice}src/static/teoria/figure`)) {
    for (const f of readdirSync(`${radice}src/static/teoria/figure/${cap}`)) assert.ok(citate.has(`/teoria/figure/${cap}/${f}`), `figura orfana: ${cap}/${f}`);
  }
});

test("capitoli spediti: nessun segnaposto, nessun testo vuoto, ascolti al pianoforte dichiarati solo se veri", () => {
  const t = TEORIA();
  for (const c of t.capitoli) {
    for (const [via, testo] of stringhe(capitoloSpedito(c.id))) assert.doesNotMatch(testo, SEGNAPOSTO, `${c.id}: ${via}`);
    const usate = [...c.sezioni.flatMap((s) => (s.clip || []).map((k) => k.id)), ...c.domande.flatMap((d) => d.clip || [])];
    assert.equal(c.soloPianoforte, usate.every((id) => strumentoDi(t.clip.clip[id]) === "pianoforte"), c.id);
  }
  assert.equal(t.capitoli.find((c) => c.id === "alto-basso-lungo-corto").soloPianoforte, false, "il capitolo 1 usa flauto, archi, voce e organo");
});

test("clip: strumento e velocita' passano al sito; la validazione rifiuta strumenti sconosciuti e velocita' fuori gamma", () => {
  const t = TEORIA();
  assert.equal(strumentoDi(t.clip.clip["timbro-flauto"]), "flauto");
  assert.equal(strumentoDi(t.clip.clip["durata-corta-lunga"]), "organo");
  assert.equal(strumentoDi(t.clip.clip["mel-su-quinta"]), "pianoforte");
  assert.equal(strumentoDi(undefined), "pianoforte");
  assert.deepEqual(t.clip.clip["intensita-piano-forte"].note.map((n) => n[3]), [32, 118], "prima piano, poi forte");
  const ok = (clip, strumenti = ["pianoforte", "flauto"]) => problemiClip({ schema: 1, clip: { a: clip } }, "p", strumenti);
  assert.deepEqual(ok({ note: [[0, 500, 60, 100]], durata_ms: 900, strumento: "flauto" }), []);
  assert.match(ok({ note: [[0, 500, 60]], durata_ms: 900, strumento: "kazoo" })[0], /strumento kazoo sconosciuto/);
  assert.match(ok({ note: [[0, 500, 60, 0]], durata_ms: 900 })[0], /nota non valida/);
  assert.match(ok({ note: [[0, 500, 60, 200]], durata_ms: 900 })[0], /nota non valida/);
  assert.match(ok({ note: [[0, 500, 60, 80, 1]], durata_ms: 900 })[0], /nota non valida/);
  // il pacchetto dichiara uno strumento: le sue clip lo ereditano
  const { clip } = unisciClip([{ nome: "x.json", dati: { schema: 1, strumento: "organo", clip: { a: { note: [[0, 100, 60]], durata_ms: 200 } } } }]);
  assert.equal(clip.a.strumento, "organo");
});

test("guardie del contenuto: un capitolo rotto viene RIFIUTATO con un messaggio che dice dove", () => {
  const base = capitoloSpedito("rigo-e-chiavi");
  assert.deepEqual(problemiCapitolo(base), []);
  const rompi = (f) => { const c = structuredClone(base); f(c); return problemiCapitolo(c, () => true, () => true, null, (cap, id) => id !== "manca", (h) => h !== "/teoria/non-esiste/"); };
  const casi = [
    [(c) => { c.sezioni[0].figura.id = "manca"; }, /figura manca: manca src\/static\/teoria\/figure\/rigo-e-chiavi\/manca\.svg/],
    [(c) => { c.sezioni[0].figura.alt = "rigo"; }, /«alt» mancante o troppo corto/],
    [(c) => { c.sezioni[0].figura.didascalia = ""; }, /didascalia mancante/],
    [(c) => { c.sezioni[0].figura.didascalia = c.sezioni[0].figura.alt; }, /alt e didascalia identici/],
    [(c) => { c.sezioni[1].paragrafi[0] = "Il sol è {{ nota }}."; }, /segnaposto .* sezioni\[1\]\.paragrafi\[0\]/],
    [(c) => { c.domande[0].spiegazione = "undefined"; }, /segnaposto/],
    [(c) => { c.sintesi = "Il rigo  e le chiavi"; }, /spazi in piu' in sintesi/],
    [(c) => { c.sezioni.at(-1).link.href = "/teoria/non-esiste/"; }, /link \/teoria\/non-esiste\/ non porta a nessuna pagina/],
    [(c) => { c.sezioni[1].clip.push(structuredClone(c.sezioni[1].clip[0])); }, /clip chiave-violino-sol4 ripetuta/],
    [(c) => { c.sezioni[1].clip[0].tastiera = "no"; }, /«tastiera» deve essere true o false/],
    [(c) => { c.sezioni[1].clip[0].didascalia = ""; }, /senza didascalia/],
    [(c) => { c.sezioni[2].id = c.sezioni[1].id; }, /id non valido o doppio/],
    [(c) => { c.domande[1].testo = c.domande[0].testo; }, /stesso testo di un'altra domanda/],
    [(c) => { c.domande[0].opzioni[1] = " "; }, /opzione vuota/],
    [(c) => { c.domande[0].clip = ["sol-tenore"]; }, /solo alle domande d'ascolto/],
    [(c) => { c.domande[0].giusta = 7; }, /fuori dalle opzioni/],
    [(c) => { delete c.descrizione; }, /«descrizione» mancante/],
    [(c) => { c.durata_lettura_min = 0; }, /durata_lettura_min/],
  ];
  for (const [f, atteso] of casi) assert.ok(rompi(f).some((m) => atteso.test(m)), `${atteso}: ${rompi(f).join(" | ")}`);
  const p = []; problemiFigura(undefined, "x", (m) => p.push(m)); assert.deepEqual(p, ["figura non valida"]);
});

test("link di «Come ti alleni»: lo strumento puo' aprirsi col metronomo gia' scelto, ma solo con parametri che lo strumento capisce", async () => {
  const { problemiLink } = await import("../src/_lib/teoria.js");
  const prova = (href) => { const p = []; problemiLink({ testo: "Apri", href }, (m) => p.push(m), (h) => ["/teoria/strumento/", "/teoria/intervalli/"].includes(h)); return p; };
  assert.deepEqual(prova("/teoria/strumento/"), []);
  assert.deepEqual(prova("/teoria/strumento/?metro=1&bpm=60&batt=2"), [], "metronomo in 2 a 60");
  assert.match(prova("/teoria/strumento/?bpm=60&metro=1")[0], /non nella sua forma .*«metro=1&bpm=60»/);
  assert.match(prova("/teoria/strumento/?metro=1&bpm=999")[0], /capirebbe «metro=1&bpm=200»/, "fuori gamma: lo strumento lo cambierebbe");
  assert.match(prova("/teoria/strumento/?metro=1&bpm=60&batt=5")[0], /non validi/, "5 battiti: lo strumento non li ha");
  assert.match(prova("/teoria/intervalli/?metro=1")[0], /valgono solo per \/teoria\/strumento\//);
  assert.match(prova("/teoria/non-esiste/?metro=1")[0], /non porta a nessuna pagina/);
  assert.match(prova("https://esempio.it/")[0], /link non valido/);
  // e i link dei capitoli spediti li passano tutti (la build li controlla con le pagine vere)
  for (const c of TEORIA().capitoli) for (const s of c.sezioni) if (s.link) assert.deepEqual(prova(s.link.href.startsWith("/teoria/strumento/") ? s.link.href : "/teoria/strumento/"), [], `${c.id}/${s.id}`);
});

test("guardie dell'insieme: file col nome sbagliato, prerequisito che viene dopo, figura che non e' un SVG di notazione", () => {
  assert.equal(misuraSvg('<svg viewBox="0 0 10 5"><g class="staff"><g class="note"/></g></svg>').larghezza, 10);
  assert.equal(misuraSvg("<svg/>"), null);
  assert.equal(misuraSvg('<svg viewBox="0 0 10 5"><g class="staff"><g class="note"/><text>Do</text></g></svg>'), null, "niente testo fuori dalle sillabe e dai segni");
  // capp. 19-20: sillabe, «cresc.», caselle, Fine/D.C. sono testo ammesso; un font da caricare no (in un <img> non arriva)
  const conSillaba = '<svg viewBox="0 0 10 5"><g class="staff"><g class="note"/><g class="verse"><g class="syl"><text><tspan>Lul</tspan></text></g></g></g></svg>';
  assert.equal(misuraSvg(conSillaba).larghezza, 10);
  assert.deepEqual(testiSvg(conSillaba), { dentro: ["Lul"], fuori: 0 });
  assert.equal(misuraSvg(conSillaba.replace("</svg>", "<style>@font-face{}</style></svg>")), null, "@font-face");
  assert.deepEqual(testiSvg('<g class="repeatMark"><text>D.C. al Fine</text></g><g class="ending"><text>1.</text></g><text>x</text>'), { dentro: ["D.C. al Fine", "1."], fuori: 1 });
  assert.deepEqual(paroleSenzaAlt({ alt: "il testo «Lul-ly, Thou»", didascalia: "D.C. al Fine" }, ["Lul", "ly,", "Thou", "D.C. al Fine", "co‿e"]), ["co"], "«co‿e»: «co» ed «e» separati; «e» c'e' gia'");
  assert.deepEqual(paroleSenzaAlt({ alt: "x", didascalia: "y" }, ["Glo"]), ["glo"]);
  assert.equal(misuraSvg('<svg viewBox="0 0 10 5"><g class="staff"/></svg>'), null, "senza note");
  assert.equal(misuraSvg('<svg viewBox="0 0 0 5"><g class="staff"><g class="note"/></g></svg>'), null);
  assert.deepEqual(capitoliMancanti([{ ordine: 1 }, { ordine: 2 }, { ordine: 3 }, { ordine: 6 }]), [4, 5]);
  assert.deepEqual(capitoliMancanti([{ ordine: 1 }, { ordine: 2 }]), []);
  assert.ok(problemiIndice([{ id: "a", ordine: 2 }, { id: "b", ordine: 1, prerequisiti: ["a"] }]).some((x) => x.includes("deve venire prima")));
});

test("indice: dice quali capitoli mancano, in parole (4 e 5), senza link a pagine che non esistono", () => {
  const t = TEORIA();
  const nj = readFileSync(new URL("../src/pages/teoria.njk", import.meta.url), "utf8");
  assert.match(nj, /data-teoria-mancanti/);
  for (const c of t.capitoli) for (const r of [c.precedente, c.successivo, ...c.prima].filter(Boolean)) assert.ok(t.capitoli.some((x) => x.url === r.url), `${c.id} -> ${r.url}`);
});
