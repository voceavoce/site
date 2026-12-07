// I capitoli di teoria pubblicati come li vive chi li apre: titolo, ascolti con la tastiera che si accende, figure di notazione,
// quiz giocato fino al risultato, «Capitolo precedente / successivo», rimandi ai prerequisiti, indice di /teoria/.
// I capitoli si leggono da content/teoria: ogni capitolo nuovo entra da solo in tutti i controlli (niente elenchi a mano).
// Il quiz e' adattivo e mescola le risposte: il test legge i dati del capitolo e clicca per TESTO.
import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";

const DIR = new URL("../../content/teoria/", import.meta.url);
const CLIP = Object.assign({}, ...readdirSync(new URL("clip/", DIR)).filter((n) => n.endsWith(".json")).map((n) => JSON.parse(readFileSync(new URL(`clip/${n}`, DIR), "utf8")).clip));
const CAPITOLI = readdirSync(DIR).filter((n) => n.endsWith(".json")).map((n) => JSON.parse(readFileSync(new URL(n, DIR), "utf8")))
  .filter((c) => c.stato_revisione === "pubblicato").sort((a, b) => a.ordine - b.ordine).map((c) => ({ ...c, url: `/teoria/${c.id}/` }));
const clipDelle = (c) => c.sezioni.flatMap((s) => s.clip || []);
/** La prima clip con la tastiera e almeno due altezze: le due note, e quando parte la seconda. */
function clipConTastiera(c) {
  for (const k of clipDelle(c).filter((x) => x.tastiera !== false)) {
    const note = CLIP[k.id].note;
    // la prima nota di altezza diversa che dura abbastanza da vederla accesa (capp. 19-20: crome da 150 ms nei melismi)
    const j = note.findIndex((n) => n[2] !== note[0][2] && n[0] > note[0][0] && n[1] >= 250);
    if (j > 0) return { id: k.id, prima: note[0][2], dopo: note[j][2], inizio: note[j][0] };
  }
  return null;
}
const GIORNO = new Date(2026, 11, 7, 12, 0, 0);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.beforeEach(async ({ page }) => { await page.clock.install({ time: GIORNO }); });

test("i capitoli pubblicati sono almeno 1-3 e 6-8", () => {
  expect(CAPITOLI.map((c) => c.ordine)).toEqual(expect.arrayContaining([1, 2, 3, 6, 7, 8]));
});

for (const cap of CAPITOLI) {
  test(`capitolo ${cap.ordine}: titolo, pubblicato, ascolti con MP3, tastiere e figure come nei dati`, async ({ page, request }) => {
    const errori = [];
    page.on("pageerror", (e) => errori.push(String(e)));
    await page.goto(cap.url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(cap.titolo);
    await expect(page.locator(".eyebrow").first()).toHaveText(`Teoria · Capitolo ${cap.ordine}`);
    await expect(page.locator("meta[name=robots]")).toHaveCount(0);
    await expect(page.locator(".teoria__bozza")).toHaveCount(0);
    const clip = clipDelle(cap);
    await expect(page.locator(".clip li")).toHaveCount(clip.length);
    await expect(page.locator(".clip .ascolto__btn")).toHaveCount(clip.length);
    await expect(page.locator(".clip figure.tastiera")).toHaveCount(clip.filter((k) => k.tastiera !== false).length);
    // ogni MP3 di ripiego c'e' e non e' vuoto
    for (const k of clip) {
      const mp3 = await page.evaluate((id) => JSON.parse(document.getElementById("gioco-clip").textContent).clip[id].mp3, k.id);
      const r = await request.get(mp3);
      expect(r.status(), mp3).toBe(200);
      expect((await r.body()).length, mp3).toBeGreaterThan(1000);
    }
    // ogni figura: caricata davvero (SVG), con il testo alternativo e la didascalia dei dati
    const figure = cap.sezioni.filter((s) => s.figura);
    await expect(page.locator("figure.figura")).toHaveCount(figure.length);
    for (const s of figure) {
      const img = page.locator(`#${s.id}-figura img`);
      await expect(img).toHaveAttribute("alt", s.figura.alt);
      await expect(page.locator(`#${s.id}-figura figcaption`)).toHaveText(s.figura.didascalia);
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((i) => i.complete && i.naturalWidth)).toBeGreaterThan(50);
      const r = await request.get(await img.getAttribute("src"));
      expect(r.status()).toBe(200);
      expect(r.headers()["content-type"]).toMatch(/svg/);
    }
    // la riga sotto il titolo dice «al pianoforte» solo se e' vero
    const soloPiano = [...clip.map((k) => k.id), ...cap.domande.flatMap((d) => d.clip || [])].every((id) => !CLIP[id].strumento);
    await expect(page.locator("p.meta").first()).toContainText(soloPiano ? "ascolti al pianoforte" : "ascolti ·");
    // la tastiera si accende con le note mentre la clip suona
    const t = clipConTastiera(cap);
    if (t) {
      const wrap = page.locator(`.clip .ascolto-wrap[data-clip="${t.id}"]`).first();
      const fig = page.locator(`li:has(.ascolto-wrap[data-clip="${t.id}"]) figure.tastiera`).first();
      await wrap.locator("button").click();
      await expect(wrap.locator("button")).toHaveAttribute("aria-pressed", "true");
      // i campioni si caricano in tempo VERO e solo dopo partono i timer dei tasti: l'orologio finto avanza a passi finche'
      // il primo tasto si accende (un solo salto in avanti poteva finire prima del caricamento)
      await expect.poll(async () => {
        await page.clock.runFor(50);
        return fig.locator(`rect[data-midi="${t.prima}"].tasto--suona`).count();
      }, { timeout: 15000 }).toBe(1);
      await page.clock.runFor(t.inizio - 50 + 100);
      await expect(fig.locator(`rect[data-midi="${t.dopo}"]`)).toHaveClass(/tasto--suona/);
      await page.clock.runFor(9000);
      await expect(page.locator(".tasto--suona")).toHaveCount(0);
    }
    expect(errori).toEqual([]);
  });

  test(`capitolo ${cap.ordine}: il quiz si gioca fino al risultato`, async ({ page }) => {
    await page.goto(cap.url);
    const dom = await page.evaluate(() => JSON.parse(document.getElementById("gioco-dati").textContent).domande);
    await page.locator("#quiz-inizia").click();
    const viste = [];
    for (let i = 0; i < 20 && (await page.locator("#domanda-testo").count()); i++) {
      const testo = (await page.locator("#domanda-testo").textContent()).trim();
      const mostrate = (await page.locator(".opzione").allTextContents()).map((x) => x.trim());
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

  test(`capitolo ${cap.ordine}: i rimandi ai prerequisiti portano a capitoli che esistono`, async ({ page, request }) => {
    await page.goto(cap.url);
    const pre = cap.prerequisiti || [];
    await expect(page.locator(".teoria__prima a")).toHaveCount(pre.length);
    for (const [i, id] of pre.entries()) {
      await expect(page.locator(".teoria__prima a").nth(i)).toHaveAttribute("href", `/teoria/${id}/`);
      expect((await request.get(`/teoria/${id}/`)).status()).toBe(200);
    }
  });
}

test("navigazione: «successivo» percorre tutti i capitoli in ordine, «precedente» torna indietro", async ({ page }) => {
  await page.goto(CAPITOLI[0].url);
  await expect(page.locator("nav.capitoli-nav a[rel=prev]")).toHaveCount(0);
  for (const c of CAPITOLI.slice(1)) {
    await page.locator("nav.capitoli-nav a[rel=next]").click();
    await expect(page).toHaveURL(new RegExp(`${esc(c.url)}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.titolo);
  }
  await expect(page.locator("nav.capitoli-nav a[rel=next]")).toHaveCount(0);
  await page.locator("nav.capitoli-nav a[rel=prev]").click();
  await expect(page).toHaveURL(new RegExp(`${esc(CAPITOLI.at(-2).url)}$`));
  await page.locator("nav.capitoli-nav a", { hasText: "Tutti i capitoli" }).click();
  await expect(page).toHaveURL(/\/teoria\/$/);
});

test("indice: tutti i capitoli in ordine, e una frase onesta su quelli che mancano", async ({ page }) => {
  await page.goto("/teoria/");
  const schede = page.locator("[data-gioco-scheda]");
  await expect(schede).toHaveCount(CAPITOLI.length);
  await expect(schede.locator("h3")).toHaveText(CAPITOLI.map((c) => c.titolo));
  await expect(schede.locator(".eyebrow")).toHaveText(CAPITOLI.map((c) => `Capitolo ${c.ordine}`));
  for (const c of CAPITOLI) await expect(page.locator(`[data-gioco-scheda="${c.id}"] h3 a`)).toHaveAttribute("href", c.url);
  await expect(schede.first().locator(".meta").first()).toHaveText(/^\d+ minuti · \d+ domande$/);
  const ordini = new Set(CAPITOLI.map((c) => c.ordine));
  const mancanti = Array.from({ length: Math.max(...ordini) }, (_, i) => i + 1).filter((n) => !ordini.has(n));
  const frase = page.locator("[data-teoria-mancanti]");
  if (mancanti.length) await expect(frase).toContainText(`${mancanti.slice(0, -1).join(", ")}${mancanti.length > 1 ? " e " : ""}${mancanti.at(-1)}`);
  else await expect(frase).toHaveCount(0);
  await expect(page.locator("meta[name=robots]")).toHaveCount(0);
  await expect(page.locator(".teoria__bozza")).toHaveCount(0);
});

test("la tastiera di allenamento resta in prova (noindex)", async ({ page }) => {
  await page.goto("/teoria/strumento/");
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);
});

test("capitolo 6: sotto la tastiera re♭ si chiama re♭, non do♯", async ({ page }) => {
  await page.goto("/teoria/toni-semitoni-alterazioni/");
  await expect(page.locator('figure.tastiera[data-clip="bemolle-re-rebemolle"] figcaption')).toHaveText("Re4 → Re♭4 · scende di 1 semitono");
  await expect(page.locator('figure.tastiera[data-clip="enarmonia-dodiesis-rebemolle"] figcaption')).toHaveText("Do♯4 → Re♭4 · stessa nota");
});

test("capitolo 1: le clip di timbro suonano con il loro strumento (campioni del flauto), non con il pianoforte", async ({ page }) => {
  await page.goto("/teoria/alto-basso-lungo-corto/");
  const wrap = page.locator('.clip .ascolto-wrap[data-clip="timbro-flauto"]');
  const campioni = page.waitForRequest((r) => /\/strumenti\/flauto\.mp3$/.test(new URL(r.url()).pathname));
  await wrap.locator("button").click();
  await campioni;
  await expect(wrap.locator("button")).toHaveAttribute("aria-pressed", "true");
  await expect(wrap.locator("audio")).toHaveCount(0);                                  // niente ripiego MP3
});
