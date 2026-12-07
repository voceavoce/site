// I capitoli di teoria pubblicati (6, 7, 8) come li vive chi li apre: titolo, ascolti con la tastiera che si accende,
// quiz giocato fino al risultato, «Capitolo precedente / successivo», rimandi ai prerequisiti, indice di /teoria/.
// Il quiz e' adattivo e mescola le risposte: il test legge i dati del capitolo e clicca per TESTO.
import { expect, test } from "@playwright/test";

const CAPITOLI = [
  { url: "/teoria/toni-semitoni-alterazioni/", id: "toni-semitoni-alterazioni", titolo: "Toni, semitoni, alterazioni", ordine: 6, clip: "semitono-mi-fa", prima: 64, dopo: 65, attesa: 1100 },
  { url: "/teoria/scala-maggiore/", id: "scala-maggiore", titolo: "La scala maggiore", ordine: 7, clip: "scala-sol-su", prima: 67, dopo: 69, attesa: 400 },
  { url: "/teoria/intervalli/", id: "intervalli", titolo: "Gli intervalli", ordine: 8, clip: "mel-su-quinta", prima: 60, dopo: 67, attesa: 1100 },
];
const GIORNO = new Date(2026, 11, 7, 12, 0, 0);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.beforeEach(async ({ page }) => { await page.clock.install({ time: GIORNO }); });

for (const cap of CAPITOLI) {
  test(`capitolo ${cap.ordine}: titolo, pubblicato (indicizzabile), ascolti con il loro MP3 e la tastiera`, async ({ page, request }) => {
    const errori = [];
    page.on("pageerror", (e) => errori.push(String(e)));
    await page.goto(cap.url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(cap.titolo);
    await expect(page.locator(".eyebrow").first()).toHaveText(`Teoria · Capitolo ${cap.ordine}`);
    await expect(page.locator("meta[name=robots]")).toHaveCount(0);
    await expect(page.locator(".teoria__bozza")).toHaveCount(0);
    const nClip = await page.locator(".clip li").count();
    expect(nClip).toBeGreaterThanOrEqual(5);
    await expect(page.locator(".clip .ascolto__btn")).toHaveCount(nClip);
    await expect(page.locator(".clip figure.tastiera")).toHaveCount(nClip);
    // il ripiego MP3 punta alla cartella del capitolo, e i file ci sono
    const mp3 = await page.evaluate((id) => JSON.parse(document.getElementById("gioco-clip").textContent).clip[id].mp3, cap.clip);
    expect(mp3).toBe(`/teoria/audio/${cap.id}/${cap.clip}.mp3`);
    const r = await request.get(mp3);
    expect(r.status()).toBe(200);
    expect(Number(r.headers()["content-length"])).toBeGreaterThan(5000);
    // la tastiera si accende con le note mentre la clip suona
    const wrap = page.locator(`.clip .ascolto-wrap[data-clip="${cap.clip}"]`).first();
    const fig = page.locator(`li:has(.ascolto-wrap[data-clip="${cap.clip}"]) figure.tastiera`).first();
    await wrap.locator("button").click();
    await expect(wrap.locator("button")).toHaveAttribute("aria-pressed", "true");
    await page.clock.runFor(200);
    await expect(fig.locator(`rect[data-midi="${cap.prima}"]`)).toHaveClass(/tasto--suona/);
    await page.clock.runFor(cap.attesa);                                              // la seconda nota: a 1000 ms (a 500 ms nella scala)
    await expect(fig.locator(`rect[data-midi="${cap.dopo}"]`)).toHaveClass(/tasto--suona/);
    await page.clock.runFor(8000);
    await expect(page.locator(".tasto--suona")).toHaveCount(0);
    expect(errori).toEqual([]);
  });

  test(`capitolo ${cap.ordine}: il quiz si gioca fino al risultato`, async ({ page }) => {
    await page.goto(cap.url);
    const dom = await page.evaluate(() => JSON.parse(document.getElementById("gioco-dati").textContent).domande);
    await page.locator("#quiz-inizia").click();
    const viste = [];
    for (let i = 0; i < 20 && (await page.locator("#domanda-testo").count()); i++) {
      const testo = (await page.locator("#domanda-testo").textContent()).trim();
      const mostrate = (await page.locator(".opzione").allTextContents()).map((t) => t.trim());
      const d = dom.find((x) => x.testo === testo && x.opzioni.every((o) => mostrate.includes(o)));
      expect(d, `domanda sconosciuta: ${testo}`).toBeTruthy();
      viste.push(d.id);
      await page.locator(".opzione", { hasText: new RegExp(`^\\s*${esc(d.opzioni[d.giusta])}\\s*$`) }).first().click();
      await expect(page.locator(".gioco__feedback")).toContainText("Giusto!");
      await page.locator("#quiz-avanti").click();
    }
    expect(viste).toHaveLength(8);
    expect(new Set(viste).size).toBe(8);
    await expect(page.locator("#quiz-titolo")).toHaveText("Quiz completato");
    await expect(page.locator(".gioco__stelle .stelle")).toHaveAttribute("aria-label", "3 stelle su 3");
  });
}

test("navigazione: precedente / successivo collegano 6 → 7 → 8 e ritorno, con i rimandi ai prerequisiti", async ({ page }) => {
  await page.goto(CAPITOLI[0].url);
  const nav = page.locator("nav.capitoli-nav");
  await expect(nav.locator("a[rel=prev]")).toHaveCount(0);
  await expect(page.locator(".teoria__prima")).toHaveCount(0);                    // il 6 non rimanda a capitoli che non ci sono
  await nav.locator("a[rel=next]").click();
  await expect(page).toHaveURL(/\/teoria\/scala-maggiore\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("La scala maggiore");
  await expect(page.locator(".teoria__prima a")).toHaveAttribute("href", "/teoria/toni-semitoni-alterazioni/");
  await page.locator("nav.capitoli-nav a[rel=next]").click();
  await expect(page).toHaveURL(/\/teoria\/intervalli\/$/);
  await expect(page.locator(".teoria__prima a")).toHaveAttribute("href", "/teoria/scala-maggiore/");
  await expect(page.locator("nav.capitoli-nav a[rel=next]")).toHaveCount(0);
  await page.locator("nav.capitoli-nav a[rel=prev]").click();
  await expect(page).toHaveURL(/\/teoria\/scala-maggiore\/$/);
  await page.locator("nav.capitoli-nav a", { hasText: "Tutti i capitoli" }).click();
  await expect(page).toHaveURL(/\/teoria\/$/);
});

test("indice: i capitoli in ordine di numero, con titolo, descrizione e durata; pagina indicizzabile e link nel piede", async ({ page }) => {
  await page.goto("/teoria/");
  const schede = page.locator("[data-gioco-scheda]");
  await expect(schede).toHaveCount(3);
  await expect(schede.locator("h3")).toHaveText(CAPITOLI.map((c) => c.titolo));
  await expect(schede.locator(".eyebrow")).toHaveText(CAPITOLI.map((c) => `Capitolo ${c.ordine}`));
  for (const c of CAPITOLI) await expect(page.locator(`[data-gioco-scheda="${c.id}"] h3 a`)).toHaveAttribute("href", c.url);
  await expect(schede.first().locator(".meta").first()).toHaveText(/^\d+ minuti · \d+ domande$/);
  await expect(page.locator("meta[name=robots]")).toHaveCount(0);
  await expect(page.locator(".teoria__bozza")).toHaveCount(0);
  await page.goto("/");
  const link = page.locator(".site-footer a[href='/teoria/']");
  await expect(link).toHaveCount(1);
  await page.goto("/en/");
  await expect(page.locator(".site-footer a[href='/teoria/']")).toHaveCount(0);      // le pagine di teoria sono solo in italiano
});

test("la tastiera di allenamento resta in prova (noindex)", async ({ page }) => {
  await page.goto("/teoria/strumento/");
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);
});

test("capitolo 6: sotto la tastiera re♭ si chiama re♭, non do♯", async ({ page }) => {
  await page.goto(CAPITOLI[0].url);
  await expect(page.locator('figure.tastiera[data-clip="bemolle-re-rebemolle"] figcaption')).toHaveText("Re4 → Re♭4 · scende di 1 semitono");
  await expect(page.locator('figure.tastiera[data-clip="enarmonia-dodiesis-rebemolle"] figcaption')).toHaveText("Do♯4 → Re♭4 · stessa nota");
});
