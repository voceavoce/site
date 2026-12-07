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

test("indice: capitoli, pannello dei progressi (senza salvataggio) con 3 medaglie dichiarate", async ({ page }) => {
  await page.goto("/teoria/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Teoria musicale");
  await expect(page.locator("[data-gioco-scheda=intervalli] [data-gioco-stato]")).toHaveText(/^\s*☆☆☆\s+Non ancora iniziato\s*$/);   // testo ESATTO: «Non ancora iniziatonull» sfuggiva a toContainText
  await expect(page.locator(".medaglia")).toHaveCount(3);                       // «Costanza» e «Ripasso fatto» servono piu' giorni: senza salvataggio non si mostrano
  await expect(page.locator(".medaglia").first()).toContainText("Finisci un quiz");   // le regole sono visibili da subito
  await expect(page.locator("[data-gioco-pannello]")).toContainText("I progressi non vengono salvati");
  await expect(page.locator("#codice-mio, #codice-altro")).toHaveCount(0);            // il codice di recupero non c'e' piu'
  await expect(page.locator("[data-gioco-ripasso]")).toBeHidden();
  await expect(page.locator("meta[name=robots]")).toHaveCount(0);                    // capitoli pubblicati: l'indice si indicizza
  await expect(page.locator("link[rel=alternate][hreflang]")).toHaveCount(0);        // pagina solo italiana: niente hreflang fantasma
});

test("ripiego MP3 (?suono=mp3): controlli nativi, mai in autoplay, e i file esistono", async ({ page, request }) => {
  await page.goto(`${CAP}?suono=mp3`);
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

test("quiz perfetto: 3 stelle e medaglie nella visita, ma niente viene salvato", async ({ page }) => {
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
  expect(await page.evaluate(() => localStorage.length)).toBe(0);                 // nulla nello storage del browser
  await page.reload();
  await expect(page.locator(".gioco__migliore")).toHaveCount(0);                   // ricaricando si riparte da zero
  await expect(page.locator("#quiz-inizia")).toHaveText("Inizia il quiz");
  await page.goto("/teoria/");
  await expect(page.locator("[data-gioco-scheda=intervalli] [data-gioco-stato]")).toHaveText(/^\s*☆☆☆\s+Non ancora iniziato\s*$/);   // testo ESATTO: «Non ancora iniziatonull» sfuggiva a toContainText
});

test("errori: nessuna promessa di ripasso, serie o giorni, perche' i progressi non si salvano", async ({ page }) => {
  await page.goto(CAP);
  const dom = await dati(page);
  await page.locator("#quiz-inizia").click();
  await giocaSessione(page, dom, () => false);
  await expect(page.locator(".gioco__stelle .stelle")).toHaveAttribute("aria-label", "0 stelle su 3");
  await expect(page.locator("#quiz")).not.toContainText("ripasso");
  await expect(page.locator("#quiz")).not.toContainText("giorni");
  await expect(page.locator("#quiz-ripasso")).toHaveCount(0);
  await expect(page.locator("[data-gioco-pannello]")).not.toContainText("Serie");
  await expect(page.locator("[data-gioco-pannello]")).not.toContainText("Azzera");
  await page.goto("/teoria/");
  await expect(page.locator("[data-gioco-ripasso]")).toBeHidden();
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

test.describe("senza JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("domande e soluzioni sono leggibili comunque", async ({ page }) => {
    await page.goto(CAP);
    await expect(page.locator("[data-gioco-statico]")).toBeVisible();
    await expect(page.locator("[data-gioco-statico] details").first()).toBeAttached();
    expect(await page.locator("[data-gioco-statico] details").count()).toBeGreaterThanOrEqual(8);
    await expect(page.getByRole("heading", { name: "Gli intervalli", level: 1 })).toBeVisible();
  });
  test("senza JS restano i lettori MP3 e la tastiera (e' SVG generato al build)", async ({ page }) => {
    await page.goto(CAP);
    const nClip = await page.locator(".clip li").count();
    await expect(page.locator(".clip audio")).toHaveCount(nClip);
    await expect(page.locator(".clip figure.tastiera svg")).toHaveCount(nClip);
    await expect(page.locator(".clip .ascolto__btn")).toHaveCount(0);
  });
});

// --- ascolti: strumenti del sito (MP3 solo ripiego) e tastiera (T-1184) ----------------------------------------------
const PRIMO_PULSANTE = ".clip .ascolto__btn";

test("ascolti: la sorgente normale sono gli strumenti; ?suono=mp3 forza l'MP3 di ripiego", async ({ page }) => {
  await page.goto(CAP);
  const nClip = await page.locator(".clip li").count();
  await expect(page.locator(PRIMO_PULSANTE)).toHaveCount(nClip);
  await expect(page.locator(".clip audio")).toHaveCount(0);
  await expect(page.locator(".suono")).toHaveCount(0);                                // niente selettore: una sola scelta
  const nNote = await page.evaluate(() => Object.keys(JSON.parse(document.getElementById("gioco-clip").textContent).clip).length);
  expect(nNote).toBeGreaterThanOrEqual(20);                                           // le note sono nella pagina
  await page.goto(`${CAP}?suono=mp3`);
  await expect(page.locator(".clip audio")).toHaveCount(nClip);
  await expect(page.locator(PRIMO_PULSANTE)).toHaveCount(0);
});

test("ascolti: nel quiz la domanda d'ascolto ha il pulsante «Ascolta», non il lettore MP3", async ({ page }) => {
  await page.goto(CAP);
  const dom = await dati(page);
  await page.locator("#quiz-inizia").click();
  for (let i = 0; i < 8 && !(await page.locator(".gioco__ascolti").count()); i++) {
    const testo = (await page.locator("#domanda-testo").textContent()).trim();
    const d = dom.find((x) => x.testo === testo);
    await page.locator(".opzione", { hasText: d.opzioni[d.giusta] }).first().click();
    await page.locator("#quiz-avanti").click();
  }
  await expect(page.locator(".gioco__ascolti .ascolto__btn").first()).toBeVisible();
  await expect(page.locator(".gioco__ascolti audio")).toHaveCount(0);
  await expect(page.locator(".gioco figure.tastiera")).toHaveCount(0);
  await page.locator(".gioco__ascolti .ascolto__btn").first().click();
  await page.clock.runFor(1500);
  await expect(page.locator(".tasto--suona")).toHaveCount(0);                          // nemmeno la tastiera della lezione: svelerebbe la risposta
});

test("tastiera: ogni clip della lezione ha la sua, con le note evidenziate e la didascalia a parole", async ({ page }) => {
  await page.goto(CAP);
  const nClip = await page.locator(".clip li").count();
  await expect(page.locator(".clip figure.tastiera")).toHaveCount(nClip);
  const quinta = page.locator('figure.tastiera[data-clip="mel-su-quinta"]').first();     // la clip compare in piu' sezioni
  await expect(quinta.locator("figcaption")).toHaveText("Do4 → Sol4 · sale di 7 semitoni");
  await expect(quinta.locator("rect.tasto--nota")).toHaveCount(2);
  await expect(quinta.locator("rect.tasto--nota").first()).toHaveAttribute("data-midi", "60");
  await expect(quinta.locator(".tasto__segno text")).toHaveText(["1", "2"]);
  const tritono = page.locator('figure.tastiera[data-clip="arm-tritono"]').first();
  await expect(tritono.locator("figcaption")).toContainText("insieme · 6 semitoni");
  await expect(tritono.locator(".tasto__segno text")).toHaveCount(0);                 // insieme: punti, non numeri
  const box = await quinta.locator("svg").boundingBox();
  expect(box.width).toBeGreaterThan(150);                                             // leggibile anche su schermo piccolo
});

test("tastiera: i tasti si accendono con le note mentre la clip suona e si spengono alla fine", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errori = [];
  page.on("pageerror", (e) => errori.push(String(e)));
  await page.goto(CAP);
  const wrap = page.locator('.ascolto-wrap[data-clip="mel-su-quinta"]').first();
  const fig = page.locator('figure.tastiera[data-clip="mel-su-quinta"]').first();
  await wrap.locator("button").click();
  await expect(wrap.locator("button")).toHaveAttribute("aria-pressed", "true");
  await page.clock.runFor(200);                                                       // prima nota (do4, a 0 ms)
  await expect(fig.locator('rect[data-midi="60"]')).toHaveClass(/tasto--suona/);
  await expect(fig.locator('rect[data-midi="67"]')).not.toHaveClass(/tasto--suona/);
  await page.clock.runFor(1100);                                                      // seconda nota (sol4, a 1000 ms)
  await expect(fig.locator('rect[data-midi="67"]')).toHaveClass(/tasto--suona/);
  await expect(fig.locator('rect[data-midi="60"]')).not.toHaveClass(/tasto--suona/);
  await page.clock.runFor(4000);                                                      // fine della clip
  await expect(fig.locator(".tasto--suona")).toHaveCount(0);
  expect(errori).toEqual([]);
});

test("tastiera: una clip che compare in due sezioni accende la tastiera della sezione dove si preme, non la prima", async ({ page }) => {
  await page.goto(CAP);
  const figure = page.locator('figure.tastiera[data-clip="mel-su-terza"]');
  expect(await figure.count()).toBeGreaterThanOrEqual(2);                              // «Do-mi» e «Terza maggiore: piu' luminosa»
  const secondo = page.locator('li:has(figure.tastiera[data-clip="mel-su-terza"])').nth(1);
  await secondo.locator(".ascolto__btn").click();
  await page.clock.runFor(200);
  await expect(figure.nth(1).locator('rect[data-midi="60"]')).toHaveClass(/tasto--suona/);
  await expect(figure.nth(0).locator(".tasto--suona")).toHaveCount(0);                 // la prima non si tocca
  await page.clock.runFor(1100);
  await expect(figure.nth(1).locator('rect[data-midi="64"]')).toHaveClass(/tasto--suona/);
  await page.clock.runFor(4000);
  await expect(page.locator(".tasto--suona")).toHaveCount(0);
});

test("tastiera: OGNI tastiera della lezione si accende col proprio pulsante (anche «Quinta che sale») e nessun'altra", async ({ page }) => {
  await page.goto(CAP);
  const voci = page.locator("li:has(figure.tastiera)");
  const n = await voci.count();
  expect(n).toBeGreaterThanOrEqual(14);
  for (let i = 0; i < n; i++) {
    const voce = voci.nth(i);
    const id = await voce.locator("figure.tastiera").getAttribute("data-clip");
    const attese = await page.evaluate((id) => JSON.parse(document.getElementById("gioco-clip").textContent).clip[id].note[0][2], id);
    await voce.locator(".ascolto__btn").click();
    await page.clock.runFor(200);                                                      // la prima nota e' accesa
    await expect(voce.locator(`rect[data-midi="${attese}"].tasto--suona`), `${id} (voce ${i})`).toHaveCount(1);
    await expect(page.locator("figure.tastiera .tasto--suona"), `${id}: solo la propria tastiera`).toHaveCount(await voce.locator("figure.tastiera .tasto--suona").count());
    await expect(voce.locator("figure.tastiera .tasto--suona").first()).toBeVisible();
    await voce.locator(".ascolto__btn").click();                                      // ferma
    await expect(page.locator(".tasto--suona")).toHaveCount(0);
  }
});

test("ascolti con gli strumenti: il pulsante suona, annuncia l'evento, si ferma da solo, e uno alla volta", async ({ page }) => {
  const errori = [];
  page.on("pageerror", (e) => errori.push(String(e)));
  await page.goto(CAP);
  await page.evaluate(() => { window.__asc = []; document.addEventListener("voceavoce:ascolto", (e) => window.__asc.push(e.detail)); });
  const pulsanti = page.locator(PRIMO_PULSANTE);
  await expect(pulsanti.first()).toHaveAccessibleName(/\S/);
  await pulsanti.first().click();
  await expect(pulsanti.first()).toHaveAttribute("aria-pressed", "true");
  await expect(pulsanti.first()).toContainText("Ferma");
  expect(await page.evaluate(() => window.__asc.length)).toBe(1);
  const det = await page.evaluate(() => window.__asc[0]);
  expect(det.sorgente).toBe("strumenti");
  expect(Object.keys(det).sort()).toEqual(["clip", "sorgente"]);                      // nessun dato personale
  await pulsanti.nth(1).click();                                                       // un altro: il primo si ferma
  await expect(pulsanti.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(pulsanti.first()).toHaveAttribute("aria-pressed", "false");
  await pulsanti.nth(1).click();                                                       // secondo clic = ferma
  await expect(pulsanti.nth(1)).toHaveAttribute("aria-pressed", "false");
  await pulsanti.first().click();
  await expect(pulsanti.first()).toHaveAttribute("aria-pressed", "true");
  await page.clock.runFor(6000);                                                       // la clip finisce da sola
  await expect(pulsanti.first()).toHaveAttribute("aria-pressed", "false");
  expect(errori).toEqual([]);
});

test.describe("campioni non raggiungibili", () => {
  // il service worker del sito serve i campioni dalla sua cache e le sue richieste non passano da page.route: lo si spegne
  test.use({ serviceWorkers: "block" });
  test("ascolti con gli strumenti: se i campioni non si caricano si ricade sul file MP3 e lo si dice", async ({ page }) => {
    await page.route("**/assets/strumenti/**", (r) => r.abort());
    await page.goto(CAP);
    const primo = page.locator(".clip .ascolto-wrap").first();
    await primo.locator("button").click();
    await expect(primo.locator("audio")).toHaveCount(1);
    await expect(primo).toContainText("uso il file MP3");
  });
});
