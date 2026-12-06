// Dall'esito di una sessione al nuovo stato: giorni, stelle, ripasso, contatori, medaglie. Pura.
import { capitoloVuoto } from "./archivio.js";
import { registraGiorno } from "./giorni.js";
import { sbagliata, risolta } from "./ripasso.js";
import { assegna } from "./medaglie.js";

/** @param modo "quiz" | "ripasso"  @returns {stato, nuove} (nuove = id delle medaglie appena guadagnate) */
export function applicaEsito(stato, capitolo, risultato, modo, oggi) {
  let cap = stato.capitoli[capitolo] ? { ...stato.capitoli[capitolo] } : capitoloVuoto();
  const contatori = { ...stato.contatori };
  // record di domande d'ascolto giuste in UN quiz (non di fila: con domande miste sarebbe quasi irraggiungibile)
  const giusteAscolto = risultato.risposte.filter((r) => r.tipo === "ascolto" && r.giusta).length;
  contatori.ascoltoMigliore = Math.max(contatori.ascoltoMigliore, Math.min(255, giusteAscolto));
  for (const r of risultato.risposte) {
    if (!r.giusta) cap = sbagliata(cap, r.q, oggi);
    else if (modo === "ripasso") cap = risolta(cap, r.q, oggi);
  }
  if (modo === "quiz") {
    cap.tentativi = Math.min(255, cap.tentativi + 1);
    cap.stelle = Math.max(cap.stelle, risultato.stelle);
    cap.migliore = Math.max(cap.migliore, risultato.percento);
  } else {
    contatori.ripassiFatti = Math.min(255, contatori.ripassiFatti + 1);
  }
  return assegna({ ...stato, giorni: registraGiorno(stato.giorni, oggi), contatori, capitoli: { ...stato.capitoli, [capitolo]: cap } });
}
