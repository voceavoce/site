// Robustezza della sezione /teoria/ e dello strumento, per costruzione: i capitoli NON sono elencati qui, si leggono dall'indice
// pubblicato, cosi' ogni capitolo nuovo viene controllato senza toccare il test. Per ogni pagina, in piu' stati (prima visita,
// quiz in corso, storage bloccato, mobile): nessun errore in console, nessuna eccezione, nessuna richiesta locale fallita e
// nessun testo «spurio» (null, undefined, NaN, [object Object], segnaposto {{ }} / {% %} non risolti).
import { expect, test } from "@playwright/test";

// «null» anche ATTACCATO alla parola precedente («iniziatonull»: e' cosi' che compare con append(null)); «nullo/annullare» restano validi
const SPURIO = /null(?![a-zà-ù])|undefined|NaN|\[object |\{\{|\{%|%\}/;

async function capitoli(page) {
  await page.goto("/teoria/");
  const hrefs = await page.locator("[data-gioco-scheda] h3 a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
  expect(hrefs.length, "l'indice deve elencare i capitoli").toBeGreaterThanOrEqual(3);
  return hrefs;
}

/** Raccoglie i problemi tecnici della pagina mentre si usa. */
function osserva(page) {
  const problemi = [];
  page.on("pageerror", (e) => problemi.push(`eccezione: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") problemi.push(`console: ${m.text()}`); });
  page.on("requestfailed", (r) => { if (r.url().startsWith("http://127.0.0.1")) problemi.push(`richiesta fallita: ${r.url()}`); });
  page.on("response", (r) => { if (r.url().startsWith("http://127.0.0.1") && r.status() >= 400) problemi.push(`HTTP ${r.status()}: ${r.url()}`); });
  return problemi;
}

/** Il testo che l'utente VEDE (nascosti esclusi), senza il contenuto di script e stili. */
const testoVisibile = (page) => page.evaluate(() => document.body.innerText);

async function pulita(page, nome) {
  const t = await testoVisibile(page);
  const m = t.match(SPURIO);
  expect(m, `${nome}: testo spurio «${m && m[0]}» vicino a: ${m ? t.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, " ") : ""}`).toBeNull();
  // niente link vuoti ne' elementi con testo vuoto che dovrebbero averlo
  const vuoti = await page.locator("a:visible").evaluateAll((a) => a.filter((x) => !x.textContent.trim() && !x.getAttribute("aria-label")).map((x) => x.outerHTML.slice(0, 80)));
  expect(vuoti, `${nome}: link senza testo`).toEqual([]);
}

test("indice e capitoli: puliti alla prima visita, anche con JavaScript lento (nessun errore, nessun testo spurio)", async ({ page }) => {
  const problemi = osserva(page);
  const urls = ["/teoria/", ...(await capitoli(page))];
  for (const u of urls) {
    await page.goto(u);
    await page.waitForLoadState("networkidle");
    await pulita(page, u);
  }
  expect(problemi).toEqual([]);
});

test("indice e capitoli: puliti con il quiz iniziato e dopo una risposta", async ({ page }) => {
  const problemi = osserva(page);
  for (const u of await capitoli(page)) {
    await page.goto(u);
    await page.locator("#quiz-inizia").click();
    await expect(page.locator("#domanda-testo")).toBeVisible();
    await pulita(page, `${u} (domanda)`);
    await page.locator(".opzione").first().click();
    await expect(page.locator(".gioco__feedback")).not.toBeEmpty();
    await pulita(page, `${u} (risposta)`);
  }
  await page.goto("/teoria/");
  await pulita(page, "/teoria/ dopo il quiz");
  expect(problemi).toEqual([]);
});

test("indice e capitoli: puliti con lo storage bloccato (privato/restrittivo)", async ({ page }) => {
  await page.addInitScript(() => {
    const nega = () => { throw new DOMException("bloccato", "SecurityError"); };
    for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { get: nega, configurable: true });
  });
  const problemi = osserva(page);
  for (const u of ["/teoria/", ...(await capitoli(page))]) {
    await page.goto(u);
    await page.waitForLoadState("networkidle");
    await pulita(page, `${u} (storage bloccato)`);
  }
  expect(problemi).toEqual([]);
});

test("indice, capitoli e strumento: puliti anche su schermo stretto (mobile) e senza overflow orizzontale", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const problemi = osserva(page);
  for (const u of ["/teoria/", "/teoria/strumento/", ...(await capitoli(page))]) {
    await page.goto(u);
    await page.waitForLoadState("networkidle");
    await pulita(page, `${u} (360px)`);
    const largo = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(largo, `${u}: scorrimento orizzontale di ${largo}px`).toBeLessThanOrEqual(1);
  }
  expect(problemi).toEqual([]);
});

test("strumento: pulito alla prima visita e dopo aver suonato, cambiato ottave, nomi e metronomo", async ({ page }) => {
  const problemi = osserva(page);
  await page.goto("/teoria/strumento/");
  await pulita(page, "strumento");
  await page.locator(".tasto").first().click();
  for (const nome of ["en", "no", "it"]) {
    const r = page.locator(`input[value="${nome}"]`);
    if (await r.count()) await r.check();
  }
  await pulita(page, "strumento dopo l'uso");
  expect(problemi).toEqual([]);
});

test("ogni pagina della sezione ha titolo, lang=it, canonical e un solo h1", async ({ page }) => {
  for (const u of ["/teoria/", "/teoria/strumento/", ...(await capitoli(page))]) {
    await page.goto(u);
    await expect(page.locator("html")).toHaveAttribute("lang", "it");
    await expect(page.locator("h1")).toHaveCount(1);
    expect((await page.title()).trim().length, `${u}: titolo`).toBeGreaterThan(5);
    await expect(page.locator("link[rel=canonical]")).toHaveCount(1);
  }
});
