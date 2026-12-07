// Guardia statica sul DOM costruito a mano (teoria, quiz, strumento): `Element.append(null)` NON scarta il null, scrive il
// testo «null» (bug visto il 07/12/2026 nelle schede dell'indice: «Non ancora iniziatonull»). Il nostro `el()` invece lo scarta.
// Regola: negli argomenti DIRETTI di append/prepend/before/after/replaceChildren non possono comparire un ramo `: null`,
// `: undefined`, `: false` o un `&&` (producono null/undefined/false): si passa da el(), o si filtra prima dell'append.
// (Dentro le chiamate annidate, per esempio el(...), i null sono sicuri: el() li scarta.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const DIR = new URL("../src/assets/js/gioco/", import.meta.url);
const CHIAMATE = /\.(append|prepend|before|after|replaceChildren)\(/g;

/** Toglie stringhe, template e commenti (sostituendoli con «S»), cosi' gli operatori nei testi non ingannano. */
export function senzaTesti(src) {
  let out = "", i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2); i = i < 0 ? src.length : i + 2; continue; }
    if (c === '"' || c === "'" || c === "`") {
      const q = c; i++;
      while (i < src.length && src[i] !== q) {
        if (src[i] === "\\") i++;
        else if (q === "`" && src[i] === "$" && src[i + 1] === "{") { // espressione dentro il template: salta le graffe bilanciate
          let d = 0; i++;
          do { if (src[i] === "{") d++; else if (src[i] === "}") d--; i++; } while (i < src.length && d > 0);
          continue;
        }
        i++;
      }
      i++; out += "S"; continue;
    }
    out += c; i++;
  }
  return out;
}

/** Gli argomenti di primo livello della chiamata che si apre dopo `da` (indice della parentesi aperta + 1). */
export function argomentiDiretti(src, da) {
  let d = 1, top = "";
  for (let i = da; i < src.length && d > 0; i++) {
    const c = src[i];
    if ("([{".includes(c)) { d++; if (d === 2) top += "#"; continue; }
    if (")]}".includes(c)) { d--; continue; }
    if (d === 1) top += c;
  }
  return top;
}

export function trovaRischi(src, nome = "") {
  const pulito = senzaTesti(src), rischi = [];
  for (const m of pulito.matchAll(CHIAMATE)) {
    const args = argomentiDiretti(pulito, m.index + m[0].length);
    if (/:\s*(null|undefined|false)\b|\?\?|&&|\|\|\s*(null|undefined)\b/.test(args)) {
      const riga = pulito.slice(0, m.index).split("\n").length;
      rischi.push(`${nome}:${riga} .${m[1]}(...) con un argomento che puo' essere null/undefined/false`);
    }
  }
  return rischi;
}

test("DOM a mano: nessun append() riceve direttamente un null/undefined/false possibile", () => {
  const rischi = [];
  for (const f of readdirSync(DIR).filter((n) => n.endsWith(".js"))) rischi.push(...trovaRischi(readFileSync(new URL(f, DIR), "utf8"), f));
  assert.deepEqual(rischi, []);
});

test("la guardia riconosce il bug dell'indice (append con ramo null) e lascia passare el()", () => {
  const male = 'stato.append(el("span", {}, "x"), " ", c ? "a" : "b",\n  da ? el("strong", {}, `${da}`) : null);';
  assert.equal(trovaRischi(male, "t").length, 1);
  const bene = 'stato.append(el("span", {}, "x", da ? el("strong") : null));';
  assert.deepEqual(trovaRischi(bene, "t"), []);
  const unaCondizioneNelTesto = 'n.append(el("p", {}, `a ${x ? "s" : null}`), "a: null");';
  assert.deepEqual(trovaRischi(unaCondizioneNelTesto, "t"), []);
});
