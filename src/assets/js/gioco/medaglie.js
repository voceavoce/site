// Medaglie (collezione): ognuna ha una condizione chiara e VISIBILE fin dall'inizio (niente medaglie «a sorpresa»:
// la gamification dichiara le regole). L'ordine e' un CONTRATTO: il codice di recupero salva i bit in questo ordine.
// Si AGGIUNGE in fondo, non si riordina e non si toglie.
export const MEDAGLIE = [
  { id: "primo-passo", nome: "Primo passo", come: "Finisci un quiz, anche con qualche errore." },
  { id: "orecchio-fino", nome: "Orecchio fino", come: "Indovina 3 domande d'ascolto nello stesso quiz." },
  { id: "tre-stelle", nome: "Tre stelle", come: "Chiudi un quiz senza errori." },
  { id: "costanza", nome: "Costanza", come: "Esercitati in 3 giorni diversi." },
  { id: "ripasso-fatto", nome: "Ripasso fatto", come: "Completa un ripasso." },
];

const CONDIZIONI = {
  "primo-passo": (s) => Object.values(s.capitoli).some((c) => c.tentativi > 0),
  "orecchio-fino": (s) => s.contatori.ascoltoMigliore >= 3,
  "tre-stelle": (s) => Object.values(s.capitoli).some((c) => c.stelle >= 3),
  "costanza": (s) => s.giorni.totali >= 3,
  "ripasso-fatto": (s) => s.contatori.ripassiFatti >= 1,
};

/** {stato, nuove}: aggiunge le medaglie le cui condizioni sono ora vere. Idempotente. Pura. */
export function assegna(stato) {
  const nuove = MEDAGLIE.filter((m) => !stato.medaglie.includes(m.id) && CONDIZIONI[m.id](stato)).map((m) => m.id);
  return { stato: nuove.length ? { ...stato, medaglie: [...stato.medaglie, ...nuove] } : stato, nuove };
}
