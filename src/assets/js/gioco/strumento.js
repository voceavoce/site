// Strumento di allenamento (/teoria/strumento/): tastiera di pianoforte con suono, intervalli, nomi delle note, nota lunga,
// metronomo e schermo intero. Niente si salva e niente si invia: le scelte vivono solo nell'indirizzo della pagina.
// Il DOM si costruisce con attributi e textContent (nessun innerHTML). La logica pura sta in strumento-lib.js, l'audio in
// strumento-audio.js; la geometria dei tasti e' la stessa delle tastiere delle lezioni (tastiera.js).
import { disposizione } from "./tastiera.js";
import {
  leggiParametri, parametriDa, ottaveMax, limitaBpm, etichetta, nomeCompleto, lettura, scegli, midiDaCodice,
  nomeAndamento, bpmDaTocchi, BPM_MIN, BPM_MAX,
} from "./strumento-lib.js";
import { Audio, Metronomo } from "./strumento-audio.js";

const NS = "http://www.w3.org/2000/svg";
const ALTO = 92;

function avvia(radice) {
  const S = leggiParametri(location.search);
  const q = (sel) => radice.querySelector(sel);
  const qa = (sel) => [...radice.querySelectorAll(sel)];
  const audio = new Audio();
  const premuti = new Map();            // id del dito/tasto -> midi
  let geom = new Map();                 // midi -> {x, w, h, nero}
  let svg = null, corrente = null;      // corrente: la nota lunga che suona
  let tocchi = [];
  const stato = q("[data-stato]"), tasti = q("[data-tasti]"), frase = q("[data-lettura]");
  const dispatch = (nome, detail) => document.dispatchEvent(new CustomEvent(nome, { detail }));

  // --- indirizzo: la sola memoria dello strumento ---------------------------------------------------------------------
  const sincronizzaUrl = () => {
    try { const p = parametriDa(S); history.replaceState(null, "", location.pathname + (p ? `?${p}` : "")); } catch { /* sandbox */ }
  };

  // --- tastiera ----------------------------------------------------------------------------------------------------------
  const el = (tag, attr = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attr)) n.setAttribute(k, v);
    return n;
  };
  function disegnaTastiera() {
    const pieno = !!radice.dataset.pieno;
    const f = pieno ? 1.8 : 1, alto = ALTO * f;
    const { tasti: lista, larghezza } = disposizione(S.da, S.da + 12 * S.ottave);
    while (tasti.firstChild) tasti.removeChild(tasti.firstChild);
    geom = new Map();
    svg = el("svg", { class: "strumento__svg", viewBox: `-1 -1 ${larghezza + 2} ${alto + 2}`, role: "group", "aria-label": "Tastiera di pianoforte", focusable: "false" });
    lista.forEach((t, i) => {
      const h = t.h * f;
      geom.set(t.midi, { x: t.x, w: t.w, h, nero: t.nero });
      svg.append(el("rect", { class: `tasto ${t.nero ? "tasto--nero" : "tasto--bianco"}`, "data-midi": t.midi, x: t.x, y: 0, width: t.w, height: h, rx: 3,
        role: "button", tabindex: i === 0 ? "0" : "-1", "aria-label": nomeCompleto(t.midi) }));
    });
    for (const t of lista) {
      const nome = !t.nero && etichetta(t.midi, S.nomi);
      if (!nome) continue;
      const x = el("text", { class: "tasto__nome", x: t.x + t.w / 2, y: alto - 6, "text-anchor": "middle", "aria-hidden": "true" });
      x.textContent = nome;
      svg.append(x);
    }
    svg.append(el("g", { class: "segni", "aria-hidden": "true" }));
    tasti.append(svg);
    marca();
    for (const m of premuti.values()) svg.querySelector(`.tasto[data-midi="${m}"]`)?.classList.add("tasto--suona");
    if (corrente !== null) svg.querySelector(`.tasto[data-midi="${corrente}"]`)?.classList.add("tasto--suona");
  }
  /** Tasti scelti per l'intervallo: classe + numeri 1 e 2 (forma, non solo colore). */
  function marca() {
    if (!svg) return;
    svg.querySelectorAll(".tasto--nota").forEach((n) => n.classList.remove("tasto--nota"));
    const g = svg.querySelector(".segni");
    while (g.firstChild) g.removeChild(g.firstChild);
    S.sel.forEach((m, i) => {
      const k = geom.get(m);
      if (!k) return;
      svg.querySelector(`.tasto[data-midi="${m}"]`)?.classList.add("tasto--nota");
      const cx = k.x + k.w / 2, cy = k.nero ? k.h - 16 : k.h - 32;
      const gr = el("g", { class: "tasto__segno" });
      gr.append(el("circle", { cx, cy, r: 9 }));
      const t = el("text", { x: cx, y: cy + 4, "text-anchor": "middle" });
      t.textContent = String(i + 1);
      gr.append(t);
      g.append(gr);
    });
  }
  const aggiornaLettura = () => { frase.textContent = lettura(S.sel, S.nomi === "en" ? "en" : "it"); };

  // --- suonare ---------------------------------------------------------------------------------------------------------------
  const segnaSuona = (midi, su) => svg?.querySelector(`.tasto[data-midi="${midi}"]`)?.classList.toggle("tasto--suona", su);
  const messaggio = (t) => { stato.textContent = t; };

  function suonaNota(midi) {
    if (S.bordone) {
      if (corrente === midi) { audio.ferma(midi); segnaSuona(midi, false); corrente = null; return; }
      if (corrente !== null) { audio.ferma(corrente); segnaSuona(corrente, false); }
      if (!audio.suona(midi, "organo")) { messaggio("Sto caricando l'organo: riprova tra un attimo."); corrente = null; return; }
      corrente = midi;
      segnaSuona(midi, true);
      dispatch("voceavoce:strumento-nota", { midi, strumento: "organo" });
      return;
    }
    if (!audio.suona(midi)) { messaggio("Il pianoforte si sta ancora caricando: riprova tra un attimo."); return; }
    segnaSuona(midi, true);
    dispatch("voceavoce:strumento-nota", { midi, strumento: "pianoforte" });
  }
  function premi(midi, id) {
    audio.sblocca();                      // nel gesto dell'utente
    messaggio("");
    premuti.set(id, midi);
    suonaNota(midi);
    S.sel = scegli(S.sel, midi);
    marca();
    aggiornaLettura();
    sincronizzaUrl();
  }
  function rilascia(id) {
    const midi = premuti.get(id);
    if (midi === undefined) return;
    premuti.delete(id);
    if (S.bordone) return;                // la nota lunga si ferma toccando di nuovo il tasto
    if (![...premuti.values()].includes(midi)) { audio.ferma(midi); segnaSuona(midi, false); }
  }
  const fermaTutto = () => {
    audio.fermaTutto();
    premuti.clear();
    corrente = null;
    svg?.querySelectorAll(".tasto--suona").forEach((n) => n.classList.remove("tasto--suona"));
  };

  tasti.addEventListener("pointerdown", (e) => {
    const k = e.target.closest?.(".tasto");
    if (!k) return;
    e.preventDefault();
    premi(Number(k.dataset.midi), `p${e.pointerId}`);
  });
  const finePuntatore = (e) => rilascia(`p${e.pointerId}`);
  window.addEventListener("pointerup", finePuntatore);
  window.addEventListener("pointercancel", finePuntatore);
  tasti.addEventListener("contextmenu", (e) => e.preventDefault());   // niente menu col tocco lungo
  window.addEventListener("blur", fermaTutto);

  // tastiera del computer: lettere A W S E D F T G Y H U J K O L P ; (per codice fisico) e, sui tasti, frecce + Invio/Spazio
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const t = e.target;
    if (t?.closest?.("input, select, textarea, [contenteditable]")) return;
    if (e.key === "Escape" && radice.dataset.pieno) { esciPieno(); return; }
    const midi = midiDaCodice(e.code, S.da, S.ottave);
    if (midi === null) return;
    e.preventDefault();
    premi(midi, `k${e.code}`);
  });
  document.addEventListener("keyup", (e) => rilascia(`k${e.code}`));
  tasti.addEventListener("keydown", (e) => {
    const k = e.target.closest?.(".tasto");
    if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
    const tutti = [...svg.querySelectorAll(".tasto")].sort((a, b) => a.dataset.midi - b.dataset.midi);
    const i = tutti.indexOf(k);
    const vai = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tutti.length - 1 }[e.key];
    if (vai !== undefined) {
      e.preventDefault();
      const n = tutti[Math.max(0, Math.min(tutti.length - 1, vai))];
      tutti.forEach((x) => x.setAttribute("tabindex", x === n ? "0" : "-1"));
      n.focus();
    } else if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
      e.preventDefault();
      premi(Number(k.dataset.midi), `t${k.dataset.midi}`);
    }
  });
  tasti.addEventListener("keyup", (e) => {
    const k = e.target.closest?.(".tasto");
    if (k && (e.key === "Enter" || e.key === " ")) rilascia(`t${k.dataset.midi}`);
  });

  // --- comandi ---------------------------------------------------------------------------------------------------------------
  const premuto = (btn, su) => { btn.setAttribute("aria-pressed", su ? "true" : "false"); };
  function aggiornaComandi() {
    const max = ottaveMax(S.da);
    qa("[data-ottave]").forEach((b) => { const n = Number(b.dataset.ottave); premuto(b, n === S.ottave); b.disabled = n > max; });
    qa("[data-da]").forEach((b) => premuto(b, Number(b.dataset.da) === S.da));
    qa("[data-nomi]").forEach((b) => premuto(b, b.dataset.nomi === S.nomi));
    qa("[data-batt]").forEach((b) => premuto(b, Number(b.dataset.batt) === S.batt));
    premuto(q("[data-bordone]"), S.bordone);
    premuto(q("[data-metro]"), S.metro);
    q("[data-metro-pannello]").hidden = !S.metro;
    q("[data-bpm-val]").textContent = String(S.bpm);
    q("[data-bpm-range]").value = String(S.bpm);
    q("[data-andamento]").textContent = nomeAndamento(S.bpm);
    disegnaBattiti(-1);
  }
  function ridisegna() {
    fermaTutto();
    S.ottave = Math.max(1, Math.min(ottaveMax(S.da), S.ottave));
    S.sel = S.sel.filter((m) => m >= S.da && m <= S.da + 12 * S.ottave);
    disegnaTastiera();
    aggiornaComandi();
    aggiornaLettura();
    sincronizzaUrl();
  }
  qa("[data-ottave]").forEach((b) => b.addEventListener("click", () => { S.ottave = Number(b.dataset.ottave); ridisegna(); }));
  qa("[data-da]").forEach((b) => b.addEventListener("click", () => { S.da = Number(b.dataset.da); ridisegna(); }));
  qa("[data-nomi]").forEach((b) => b.addEventListener("click", () => { S.nomi = b.dataset.nomi; ridisegna(); }));
  q("[data-bordone]").addEventListener("click", () => {
    S.bordone = !S.bordone;
    if (S.bordone) {
      audio.sblocca();
      audio.carica("organo").catch(() => { messaggio("Non riesco a caricare l'organo per la nota lunga."); S.bordone = false; aggiornaComandi(); });
    } else if (corrente !== null) { audio.ferma(corrente); segnaSuona(corrente, false); corrente = null; }
    aggiornaComandi();
    sincronizzaUrl();
  });

  // --- metronomo ---------------------------------------------------------------------------------------------------------------
  const batt = q("[data-battiti]");
  function disegnaBattiti(attivo) {
    while (batt.firstChild) batt.removeChild(batt.firstChild);
    for (let i = 0; i < S.batt; i++) {
      const s = document.createElement("span");
      s.textContent = String(i + 1);
      if (i === attivo) s.className = "si";
      batt.append(s);
    }
  }
  const metronomo = new Metronomo(audio, (i) => { if (S.metro) disegnaBattiti(i); });
  const impostaBpm = (n) => {
    S.bpm = limitaBpm(n);
    q("[data-bpm-val]").textContent = String(S.bpm);
    q("[data-bpm-range]").value = String(S.bpm);
    q("[data-andamento]").textContent = nomeAndamento(S.bpm);
    metronomo.imposta(S.bpm, S.batt);
    sincronizzaUrl();
  };
  q("[data-metro]").addEventListener("click", () => {
    S.metro = !S.metro;
    if (S.metro) metronomo.avvia(S.bpm, S.batt); else { metronomo.ferma(); }
    aggiornaComandi();
    sincronizzaUrl();
  });
  qa("[data-bpm]").forEach((b) => b.addEventListener("click", () => impostaBpm(S.bpm + Number(b.dataset.bpm))));
  q("[data-bpm-range]").addEventListener("input", (e) => impostaBpm(e.target.value));
  qa("[data-batt]").forEach((b) => b.addEventListener("click", () => { S.batt = Number(b.dataset.batt); metronomo.imposta(S.bpm, S.batt); aggiornaComandi(); sincronizzaUrl(); }));
  q("[data-tap]").addEventListener("click", () => {
    tocchi = [...tocchi, performance.now()].slice(-8);
    const b = bpmDaTocchi(tocchi);
    if (b) impostaBpm(b);
  });

  // --- schermo intero (su iPhone non esiste per gli elementi: allora lo schermo intero e' simulato) ---------------------------
  async function entraPieno() {
    radice.dataset.pieno = "1";
    document.documentElement.classList.add("strumento-pieno");
    q("[data-esci]").hidden = false;
    q("[data-pieno]").hidden = true;
    try {
      if (radice.requestFullscreen) {
        await radice.requestFullscreen({ navigationUI: "hide" });
        radice.dataset.reale = "1";
        await screen.orientation?.lock?.("landscape").catch(() => {});
      }
    } catch { /* resta lo schermo intero simulato */ }
    disegnaTastiera();
  }
  function esciPieno() {
    if (!radice.dataset.pieno) return;
    delete radice.dataset.pieno;
    delete radice.dataset.reale;
    document.documentElement.classList.remove("strumento-pieno");
    q("[data-esci]").hidden = true;
    q("[data-pieno]").hidden = false;
    try { screen.orientation?.unlock?.(); } catch { /* non supportato */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    disegnaTastiera();
  }
  q("[data-pieno]").addEventListener("click", entraPieno);
  q("[data-esci]").addEventListener("click", esciPieno);
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && radice.dataset.pieno && radice.dataset.reale) esciPieno(); });
  if (!radice.requestFullscreen) q("[data-pieno]").textContent = "⛶ A tutto schermo";

  // --- avvio -------------------------------------------------------------------------------------------------------------------
  radice.hidden = false;
  messaggio("Carico il pianoforte…");
  ridisegna();
  audio.precarica().then(() => { messaggio(S.metro && !metronomo.attivo ? "Il metronomo parte al primo tocco." : ""); dispatch("voceavoce:strumento-pronto", {}); }).catch(() => messaggio("Non riesco a caricare il pianoforte: controlla la connessione e ricarica la pagina."));
  if (S.metro) messaggio("Il metronomo parte al primo tocco.");   // nessun audio parte da solo
  document.addEventListener("pointerdown", () => {
    if (S.metro && !metronomo.attivo) metronomo.avvia(S.bpm, S.batt);
  }, { once: true });
}

if (typeof document !== "undefined") {
  const radice = document.querySelector("[data-strumento]");
  if (radice) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => avvia(radice)); else avvia(radice); }
}
