// Teoria e quiz (/teoria/): il gioco come lo vive chi lo apre. Si gioca un quiz VERO nel browser, si controllano
// stelle, medaglie, ripasso a intervalli (con l'orologio simulato), codice di recupero e comportamento con lo
// storage bloccato. Il quiz e' adattivo e mescola le risposte: il test legge i dati del capitolo e clicca per TESTO.
import { expect, test } from "@playwright/test";

const CAP = "/teoria/intervalli/";
const GIORNO = new Date(2026, 11, 7, 12, 0, 0);
const dopo = (giorni) => new Date(GIORNO.getTime() + giorni * 86400000);

async function dati(page) {
  return page.evaluate(() => JSON.parse(document.getElementById("gioco-dati").textContent).domande);
}

/** Gioca tutta la sessione in corso: `giuste(domanda)` decide se rispondere bene. Ritorna i testi delle domande viste. */
async function giocaSessione(page, dom, giuste) {
  const viste = [];
  for (let i = 0; i < 40; i++) {
    const titolo = page.locator("#domanda-testo");
    if (!(await titolo.count())) break;
    const testo = (await titolo.textContent()).trim();
    const mostrate = (await page.locator(".opzione").allTextContents()).map((t) => t.trim());
    const d = dom.find((x) => x.testo === testo && x.opzioni.length === mostrate.length && x.opzioni.every((o) => mostrate.includes(o)));
    expect(d, `domanda sconosciuta: ${testo}`).toBeTruthy();
    viste.push(d.id);
    const bene = giuste(d);
    const voluta = bene ? d.opzioni[d.giusta] : d.opzioni[(d.giusta + 1) % d.opzioni.length];
    await page.locator(".opzione", { hasText: new RegExp(`^\\s*${voluta.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first().click();
    await expect(page.locator(".gioco__feedback")).toContainText(bene ? "Giusto!" : "Non proprio");
    await page.locator("#quiz-avanti").click();
  }
  return viste;
}

test.beforeEach(async ({ page }) => { await page.clock.install({ time: GIORNO }); });

test("indice: capitoli, pannello dei progressi con 5 medaglie dichiarate e codice di recupero", async ({ page }) => {
  await page.goto("/teoria/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Teoria musicale");
  await expect(page.locator("[data-gioco-scheda=intervalli] [data-gioco-stato]")).toContainText("Non ancora iniziato");
  await expect(page.locator(".medaglia")).toHaveCount(5);
  await expect(page.locator(".medaglia").first()).toContainText("Finisci un quiz");   // le regole sono visibili da subito
  await expect(page.locator("#codice-mio")).toHaveValue(/^[0-9A-Z]{4}(-[0-9A-Z]{1,4})+$/);
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);
  await expect(page.locator("link[rel=alternate][hreflang]")).toHaveCount(0);        // pagina solo italiana: niente hreflang fantasma
});

test("capitolo: gli ascolti sono controlli nativi, mai in autoplay, e i file esistono", async ({ page, request }) => {
  await page.goto(CAP);
  const audio = page.locator("audio");
  expect(await audio.count()).toBeGreaterThan(10);
  for (const src of await audio.evaluateAll((a) => a.map((x) => ({ src: x.getAttribute("src"), auto: x.autoplay, ctrl: x.controls, label: x.getAttribute("aria-label") })))) {
    expect(src.auto).toBe(false); expect(src.ctrl).toBe(true); expect(src.label).toBeTruthy();
  }
  const prima = await page.locator("audio").first().getAttribute("src");
  const r = await request.get(prima);
  expect(r.status()).toBe(200);
  expect(Number(r.headers()["content-length"])).toBeGreaterThan(5000);
});

test("quiz perfetto: 3 stelle, medaglie, progressi salvati e ritrovati dopo il ricaricamento", async ({ page }) => {
  await page.goto(CAP);
  const dom = await dati(page);
  const eventi = await page.evaluateHandle(() => { const e = []; document.addEventListener("voceavoce:quiz-esito", (ev) => e.push(ev.detail)); return e; });
  await page.locator("#quiz-inizia").click();
  const viste = await giocaSessione(page, dom, () => true);
  expect(viste).toHaveLength(8);
  expect(new Set(viste).size).toBe(8);
  await expect(page.locator("#quiz-titolo")).toHaveText("Quiz completato");
  await expect(page.locator(".gioco__stelle .stelle")).toHaveAttribute("aria-label", "3 stelle su 3");
  await expect(page.locator(".gioco__nuove")).toContainText("Primo passo");
  await expect(page.locator(".gioco__nuove")).toContainText("Tre stelle");
  const ev = await eventi.jsonValue();
  expect(ev).toEqual([{ capitolo: "intervalli", modo: "quiz", giuste: 8, totale: 8, stelle: 3 }]);   // nessun dato personale
  expect(await page.evaluate(() => localStorage.getItem("vav_gioco_v1"))).toContain("tre-stelle");
  await page.reload();
  await expect(page.locator(".gioco__migliore")).toContainText("100%");
  expect(await page.locator(".medaglia--presa").count()).toBeGreaterThanOrEqual(2);   // + «Orecchio fino» se nel quiz c'erano 3 ascolti
  await page.goto("/teoria/");
  await expect(page.locator("[data-gioco-scheda=intervalli] [data-gioco-stato]")).toContainText("Migliore: 100%");
});

test("errori e ripasso: tornano il giorno dopo, e rifarli bene da' la medaglia", async ({ page }) => {
  await page.goto(CAP);
  const dom = await dati(page);
  await page.locator("#quiz-inizia").click();
  await giocaSessione(page, dom, () => false);
  await expect(page.locator(".gioco__stelle .stelle")).toHaveAttribute("aria-label", "0 stelle su 3");
  await expect(page.getByText("torneranno nel ripasso di domani")).toBeVisible();
  await expect(page.getByText("Non è una penalità")).toBeVisible();
  await page.reload();
  await expect(page.locator("#quiz-ripasso")).toHaveCount(0);                   // oggi non c'e' ancora nulla da ripassare
  await expect(page.getByText("Prossimo ripasso: domani")).toBeVisible();
  await page.clock.setFixedTime(dopo(1));
  await page.reload();
  await expect(page.locator("#quiz-ripasso")).toContainText("(8)");
  await page.goto("/teoria/");
  await expect(page.locator("[data-gioco-ripasso]")).toContainText("8 domande da ripassare oggi");
  await page.goto(CAP);
  await page.locator("#quiz-ripasso").click();
  await expect(page.locator(".gioco__prog")).toContainText("Ripasso · domanda 1 di 8");
  await giocaSessione(page, dom, () => true);
  await expect(page.locator("#quiz-titolo")).toHaveText("Ripasso completato");
  await expect(page.locator(".gioco__nuove")).toContainText("Ripasso fatto");
  await page.clock.setFixedTime(dopo(2));
  await page.reload();
  await expect(page.locator("#quiz-ripasso")).toHaveCount(0);                   // al passo successivo (3 giorni) non e' ancora ora
  await page.clock.setFixedTime(dopo(4));
  await page.reload();
  await expect(page.locator("#quiz-ripasso")).toContainText("(8)");
});

test("tastiera: si risponde con Invio e il focus segue il flusso (domanda -> Avanti)", async ({ page }) => {
  await page.goto(CAP);
  const dom = await dati(page);
  await page.locator("#quiz-inizia").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#domanda-testo")).toBeFocused();
  const testo = (await page.locator("#domanda-testo").textContent()).trim();
  const d = dom.find((x) => x.testo === testo);
  const opz = page.locator(".opzione", { hasText: d.opzioni[d.giusta] }).first();
  await opz.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#quiz-avanti")).toBeFocused();
  await expect(page.locator(".opzione--giusta .opzione__segno")).toHaveText("✓");   // l'esito non e' solo un colore
  await expect(page.locator(".opzione[aria-disabled=true]").first()).toBeVisible();
  await page.locator(".opzione[aria-disabled=true]").first().click({ force: true });   // un secondo clic non cambia la risposta
  await expect(page.locator(".gioco__feedback")).toContainText("Giusto!");
});

test("codice di recupero: si azzera, si reincolla, e i progressi tornano", async ({ page }) => {
  await page.goto(CAP);
  const dom = await dati(page);
  await page.locator("#quiz-inizia").click();
  await giocaSessione(page, dom, () => true);
  await page.getByRole("button", { name: "Chiudi" }).click();
  const medaglie = await page.locator(".medaglia--presa").count();
  const codice = await page.locator("#codice-mio").inputValue();
  expect(codice.replace(/-/g, "").length).toBeLessThanOrEqual(64);
  await page.getByRole("button", { name: "Azzera i progressi" }).click();
  await page.getByRole("button", { name: "Sì, cancella tutto" }).click();
  await expect(page.locator(".medaglia--presa")).toHaveCount(0);
  await expect(page.locator("#quiz-inizia")).toHaveText("Inizia il quiz");
  await page.locator("#codice-altro").fill("AAAA-BBBB-CCCC");
  await page.getByRole("button", { name: "Riprendi da un codice" }).click();
  await expect(page.getByText("Non riconosco questo codice").or(page.getByText("Il codice non torna"))).toBeVisible();
  await page.locator("#codice-altro").fill(codice.toLowerCase().replace(/-/g, " "));
  await page.getByRole("button", { name: "Riprendi da un codice" }).click();
  await expect(page.getByText(`Codice valido: 3 stelle e ${medaglie} medaglie`)).toBeVisible();
  await page.getByRole("button", { name: "Sì, sostituisci" }).click();
  await expect(page.locator(".medaglia--presa")).toHaveCount(medaglie);
  await expect(page.locator(".gioco__migliore")).toContainText("100%");
});

test("storage bloccato: il gioco funziona in memoria e lo dice", async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("blocked"); }; Storage.prototype.getItem = () => { throw new Error("blocked"); }; });
  await page.goto(CAP);
  await expect(page.locator(".gioco__avviso")).toContainText("non permette di salvare");
  const dom = await dati(page);
  await page.locator("#quiz-inizia").click();
  await giocaSessione(page, dom, () => true);
  await expect(page.locator("#quiz-titolo")).toHaveText("Quiz completato");
});

test.describe("senza JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("domande e soluzioni sono leggibili comunque", async ({ page }) => {
    await page.goto(CAP);
    await expect(page.locator("[data-gioco-statico]")).toBeVisible();
    await expect(page.locator("[data-gioco-statico] details").first()).toBeAttached();
    expect(await page.locator("[data-gioco-statico] details").count()).toBeGreaterThanOrEqual(8);
    await expect(page.getByRole("heading", { name: "Gli intervalli", level: 1 })).toBeVisible();
  });
});
