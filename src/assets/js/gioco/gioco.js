// Interfaccia del quiz e dei progressi (pagine /teoria/). Tutto lo stato sta in localStorage (archivio.js): nessun
// invio di dati, nessun account. Il DOM si costruisce SOLO con textContent/attributi: nessun innerHTML.
// Accessibilita': nessun tempo limite, nessun audio in autoplay (controlli nativi), feedback in aria-live, esito mai
// affidato al solo colore (✓ / ✗ + parole), animazioni solo se l'utente non le ha disattivate (vedi gioco.css).
import { creaArchivio, storageDelBrowser, capitoloVuoto } from "./archivio.js";
import { giornoDa, descriviScadenza } from "./giorni.js";
import { Sessione } from "./sessione.js";
import { applicaEsito } from "./esito.js";
import { dovute, prossima } from "./ripasso.js";
import { MEDAGLIE } from "./medaglie.js";
import { inizializzaAudio, ascoltoVivo, potenziaClipStatiche } from "./audio.js";

const NUMERO_DOMANDE = 8;
// Decisione dell'utente (2026-12-06): per ora i progressi NON si salvano (niente localStorage, niente codice di recupero): stelle e
// medaglie vivono solo finche' la pagina e' aperta. Il salvataggio vero sara' sul server, con un codice di accesso rilasciato dal
// sistema (non un codice che «contiene» i progressi). Con `false` il ripasso a giorni e la serie non hanno senso e non si mostrano;
// il motore (archivio, ripasso, giorni, codice.js) resta com'e', provato dai test unit, per quando ci sara' il server.
const SALVA_PROGRESSI = false;
const MSG_NON_SALVA = "I progressi non vengono salvati: restano finché tieni aperta questa pagina.";
const SOLO_CON_SALVATAGGIO = new Set(["costanza", "ripasso-fatto"]); // medaglie che richiedono piu' giorni

/** Crea un elemento: el("button", {type:"button", class:"btn"}, "testo", altroNodo). */
export function el(tag, attr = {}, ...figli) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? "" : v);
  for (const f of figli.flat()) if (f !== null && f !== undefined && f !== false) n.append(f.nodeType ? f : document.createTextNode(String(f)));
  return n;
}
const svuota = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };
const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
export const stelleTesto = (n) => "★".repeat(n) + "☆".repeat(3 - n);
const stelleAria = (n) => `${plurale(n, "stella", "stelle")} su 3`;

function leggiJson(id) {
  const n = document.getElementById(id);
  try { return n ? JSON.parse(n.textContent) : null; } catch { return null; }
}
const annuncia = (regione, testo) => { regione.textContent = ""; setTimeout(() => { regione.textContent = testo; }, 30); };

/** Contesto condiviso dalla pagina: archivio, registro, oggi. */
function contesto() {
  const archivio = creaArchivio(SALVA_PROGRESSI ? storageDelBrowser() : null);
  return { archivio, salva: SALVA_PROGRESSI, registro: leggiJson("gioco-registro") || [], oggi: () => giornoDa(new Date()) };
}
const notifica = () => document.dispatchEvent(new CustomEvent("vav:stato-cambiato"));

// --- pannello: medagliere (e serie, solo se i progressi si salvano) --------------------------------------------------------
function montaPannello(radice, ctx) {
  const disegna = () => {
    const stato = ctx.archivio.carica();
    svuota(radice);
    radice.append(el("h2", { id: "pannello-titolo" }, ctx.salva ? "I tuoi progressi" : "I tuoi progressi in questa visita"));
    if (!ctx.archivio.persistente) {
      radice.append(el("p", { class: "gioco__avviso", role: "note" }, MSG_NON_SALVA));
    }
    const g = stato.giorni;
    if (ctx.salva) radice.append(el("p", { class: "gioco__serie" }, g.totali
      ? `Ti sei esercitato in ${plurale(g.totali, "giorno", "giorni")}. Serie attuale: ${g.serie}. I giorni di riposo non fanno male: la serie riparte quando vuoi.`
      : "Nessun esercizio ancora: il primo quiz ti dà la prima medaglia."));
    else if (!stato.medaglie.length) radice.append(el("p", { class: "gioco__serie" }, "Nessun esercizio ancora: il primo quiz ti dà la prima medaglia."));
    radice.append(el("h3", {}, "Medaglie"));
    radice.append(el("ul", { class: "medagliere" }, MEDAGLIE.filter((m) => ctx.salva || !SOLO_CON_SALVATAGGIO.has(m.id)).map((m) => {
      const presa = stato.medaglie.includes(m.id);
      return el("li", { class: presa ? "medaglia medaglia--presa" : "medaglia" },
        el("span", { class: "medaglia__segno", "aria-hidden": "true" }, presa ? "★" : "○"),
        el("span", {}, el("strong", {}, m.nome), " ", presa ? el("span", { class: "sr-only" }, "(ottenuta) ") : el("span", { class: "sr-only" }, "(da ottenere) "), m.come));
    })));
  };
  disegna();
  document.addEventListener("vav:stato-cambiato", disegna);
}

// --- indice: schede dei capitoli e ripasso del giorno --------------------------------------------------------
function montaIndice(ctx) {
  const disegna = () => {
    const stato = ctx.archivio.carica(), oggi = ctx.oggi();
    let totaleDovute = 0;
    for (const scheda of document.querySelectorAll("[data-gioco-scheda]")) {
      const id = scheda.dataset.giocoScheda;
      const cap = stato.capitoli[id] || capitoloVuoto();
      const da = dovute(cap, oggi).length;
      totaleDovute += da;
      const stato_el = scheda.querySelector("[data-gioco-stato]");
      svuota(stato_el);
      // el() scarta i figli null; Element.append() no (scriverebbe «null»): qui si passa da el()
      stato_el.append(el("span", {},
        el("span", { class: "stelle", role: "img", "aria-label": cap.tentativi ? stelleAria(cap.stelle) : "Non ancora iniziato" }, cap.tentativi ? stelleTesto(cap.stelle) : "☆☆☆"),
        " ", cap.tentativi ? `Migliore: ${cap.migliore}%` : "Non ancora iniziato",
        da ? el("strong", { class: "gioco__badge" }, ` · ${plurale(da, "domanda da ripassare", "domande da ripassare")}`) : null));
    }
    const box = document.querySelector("[data-gioco-ripasso]");
    if (box && ctx.salva) {
      svuota(box);
      box.hidden = false;
      const prossimi = Object.values(stato.capitoli).map((c) => prossima(c, oggi)).filter((x) => x !== null);
      box.append(el("h2", {}, "Ripasso del giorno"));
      box.append(el("p", {}, totaleDovute
        ? `Hai ${plurale(totaleDovute, "domanda", "domande")} da ripassare oggi. Aprili dal capitolo: ci vogliono due minuti.`
        : prossimi.length ? `Niente da ripassare oggi. Prossimo ripasso: ${descriviScadenza(Math.min(...prossimi), oggi)}.` : "Quando sbagli una risposta, torna qui dopo 1, 3 e 7 giorni: nessuna fretta, nessun voto."));
    }
  };
  disegna();
  document.addEventListener("vav:stato-cambiato", disegna);
}

// --- capitolo: il quiz --------------------------------------------------------------------------------------
function montaQuiz(radice, ctx, dati) {
  const live = el("div", { class: "sr-only", role: "status", "aria-live": "polite" });
  radice.after(live);
  const idCap = dati.capitolo;

  const schermataIniziale = () => {
    const stato = ctx.archivio.carica(), oggi = ctx.oggi();
    const cap = stato.capitoli[idCap] || capitoloVuoto();
    const da = dovute(cap, oggi);
    svuota(radice);
    radice.dataset.vista = "iniziale";
    radice.append(el("h2", { id: "quiz-titolo", tabindex: "-1" }, "Mettiti alla prova"));
    radice.append(el("p", {}, `${NUMERO_DOMANDE} domande, a scelta e d'ascolto. Non c'è tempo limite e puoi riascoltare quanto vuoi: le domande si adattano a come rispondi.`));
    if (cap.tentativi) radice.append(el("p", { class: "gioco__migliore" }, el("span", { class: "stelle", role: "img", "aria-label": stelleAria(cap.stelle) }, stelleTesto(cap.stelle)), ` Il tuo migliore: ${cap.migliore}% in ${plurale(cap.tentativi, "tentativo", "tentativi")}.`));
    const azioni = el("div", { class: "gioco__riga" });
    const inizia = el("button", { type: "button", class: "btn", id: "quiz-inizia" }, cap.tentativi ? "Rifai il quiz" : "Inizia il quiz");
    inizia.addEventListener("click", () => gioca(new Sessione(dati.domande, { n: NUMERO_DOMANDE }), "quiz"));
    azioni.append(inizia);
    if (da.length && ctx.salva) {
      const r = el("button", { type: "button", class: "btn btn--ghost", id: "quiz-ripasso" }, `Ripasso del giorno (${da.length})`);
      r.addEventListener("click", () => gioca(new Sessione(dati.domande, { ids: da }), "ripasso"));
      azioni.append(r);
    } else if (ctx.salva) {
      const p = prossima(cap, oggi);
      if (p !== null) azioni.append(el("span", { class: "gioco__nota" }, `Prossimo ripasso: ${descriviScadenza(p, oggi)}.`));
    }
    radice.append(azioni);
    radice.append(el("p", { class: "gioco__nota" }, ctx.archivio.persistente ? "I tuoi progressi restano su questo dispositivo, nel browser: nessun account." : MSG_NON_SALVA));
  };

  const gioca = (sess, modo) => {
    const mostra = () => {
      const c = sess.prossima();
      if (!c) return fine(sess, modo);
      const d = c.domanda;
      svuota(radice);
      radice.dataset.vista = "domanda";
      const num = sess.numero;
      radice.append(
        el("p", { class: "gioco__prog" }, modo === "ripasso" ? `Ripasso · domanda ${num} di ${sess.totale}` : `Domanda ${num} di ${sess.totale}`),
        el("progress", { max: sess.totale, value: num - 1, "aria-label": "Avanzamento del quiz" }),
        el("h2", { id: "domanda-testo", tabindex: "-1", class: "gioco__domanda" }, d.testo));
      if (d.clip?.length) {
        radice.append(el("div", { class: "gioco__ascolti" }, d.clip.map((id, i) => el("figure", { class: "gioco__ascolto" },
          d.clip.length > 1 ? el("figcaption", {}, `Ascolto ${"AB"[i]}`) : el("figcaption", {}, "Ascolta"),
          ascoltoVivo({ id, preload: "auto", etichetta: d.clip.length > 1 ? `Ascolto ${"AB"[i]}` : "Ascolta le due note" })))));
      }
      const opzioni = el("div", { class: "gioco__opzioni", role: "group", "aria-labelledby": "domanda-testo" });
      const feed = el("div", { class: "gioco__feedback", role: "status", "aria-live": "polite" });
      const bottoni = c.ordine.map((orig, pos) => {
        const b = el("button", { type: "button", class: "opzione" }, el("span", { class: "opzione__segno", "aria-hidden": "true" }), d.opzioni[orig]);
        b.addEventListener("click", () => {
          if (opzioni.dataset.fatto) return;
          opzioni.dataset.fatto = "1";
          const r = sess.rispondi(pos);
          bottoni.forEach((x, i) => {
            x.setAttribute("aria-disabled", "true");
            const seg = x.firstChild;
            if (i === r.posizioneGiusta) { x.classList.add("opzione--giusta"); seg.textContent = "✓"; }
            else if (i === pos) { x.classList.add("opzione--errata"); seg.textContent = "✗"; }
          });
          feed.classList.add(r.giusta ? "gioco__feedback--ok" : "gioco__feedback--no");
          feed.append(el("strong", {}, r.giusta ? "Giusto! " : `Non proprio. La risposta giusta è «${d.opzioni[c.ordine[r.posizioneGiusta]]}». `), r.spiegazione);
          const avanti = el("button", { type: "button", class: "btn", id: "quiz-avanti" }, sess.risposte.length >= sess.totale ? "Vedi il risultato" : "Avanti");
          avanti.addEventListener("click", mostra);
          radice.append(avanti);
          avanti.focus();
        });
        return b;
      });
      opzioni.append(...bottoni);
      radice.append(opzioni, feed);
      document.getElementById("domanda-testo").focus({ preventScroll: false });
    };
    mostra();
  };

  const fine = (sess, modo) => {
    const ris = sess.risultato;
    const prima = ctx.archivio.carica();
    const { stato, nuove } = applicaEsito(prima, idCap, ris, modo, ctx.oggi());
    ctx.archivio.salva(stato);
    document.dispatchEvent(new CustomEvent("voceavoce:quiz-esito", { detail: { capitolo: idCap, modo, giuste: ris.giuste, totale: ris.totale, stelle: ris.stelle } }));
    svuota(radice);
    radice.dataset.vista = "fine";
    radice.append(el("h2", { id: "quiz-titolo", tabindex: "-1" }, modo === "ripasso" ? "Ripasso completato" : "Quiz completato"));
    if (modo === "quiz") radice.append(el("p", { class: "gioco__stelle" }, el("span", { class: "stelle stelle--grandi", role: "img", "aria-label": stelleAria(ris.stelle) }, stelleTesto(ris.stelle))));
    radice.append(el("p", {}, `Hai risposto bene a ${ris.giuste} domande su ${ris.totale} (${ris.percento}%).`));
    if (nuove.length) {
      radice.append(el("div", { class: "gioco__nuove", role: "status" }, el("strong", {}, nuove.length === 1 ? "Nuova medaglia!" : "Nuove medaglie!"),
        el("ul", {}, nuove.map((id) => { const m = MEDAGLIE.find((x) => x.id === id); return el("li", {}, `★ ${m.nome}: ${m.come}`); }))));
    }
    const cap = stato.capitoli[idCap];
    if (ctx.salva && ris.errate.length) radice.append(el("p", {}, `${plurale(ris.errate.length, "domanda tornerà", "domande torneranno")} nel ripasso di domani, poi dopo 3 e 7 giorni: così restano in testa. Non è una penalità.`));
    else if (ctx.salva && cap.ripasso.length === 0 && modo === "ripasso") radice.append(el("p", {}, "Niente più da ripassare per ora."));
    const azioni = el("div", { class: "gioco__riga" });
    const ancora = el("button", { type: "button", class: "btn" }, "Rifai il quiz");
    ancora.addEventListener("click", () => gioca(new Sessione(dati.domande, { n: NUMERO_DOMANDE }), "quiz"));
    const indietro = el("button", { type: "button", class: "btn btn--ghost" }, "Chiudi");
    indietro.addEventListener("click", () => { schermataIniziale(); document.getElementById("quiz-titolo").focus(); });
    azioni.append(ancora, indietro);
    radice.append(azioni);
    document.getElementById("quiz-titolo").focus();
    annuncia(live, `Quiz completato: ${ris.giuste} su ${ris.totale}.`);
    notifica();
  };

  schermataIniziale();
  // solo la schermata iniziale si ridisegna da sola (dopo azzeramento o codice): domanda e risultato non si toccano
  document.addEventListener("vav:stato-cambiato", () => { if (radice.dataset.vista === "iniziale") schermataIniziale(); });
}

function avvia() {
  const ctx = contesto();
  const quiz = document.querySelector("[data-gioco-app]");
  const dati = leggiJson("gioco-dati");
  document.querySelectorAll("[data-gioco-statico]").forEach((n) => { n.hidden = true; });
  inizializzaAudio({ clip: leggiJson("gioco-clip")?.clip || {}, ricerca: location.search });
  potenziaClipStatiche();
  if (quiz && dati) { quiz.hidden = false; montaQuiz(quiz, ctx, dati); }
  const pannello = document.querySelector("[data-gioco-pannello]");
  if (pannello) montaPannello(pannello, ctx);
  if (document.querySelector("[data-gioco-scheda]")) montaIndice(ctx);
}

if (typeof document !== "undefined" && document.querySelector("[data-gioco-pannello], [data-gioco-app]")) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", avvia); else avvia();
}
