// «Nel repertorio» del capitolo di teoria e il link verso il player alla battuta giusta (?battuta=N&voce=T).
// Il capitolo si controlla sul testo e sugli indirizzi (niente audio); il player sul brano di prova _prova, con gli audio
// sintetici di helpers.mjs: la testina deve fermarsi all'inizio della battuta chiesta, SENZA partire da sola.
import { expect } from "@playwright/test";
import { test, apriPlayer, intercettaAudio, raccogliErrori, SYNC } from "./helpers.mjs";

const CAP = "/teoria/intervalli/";

test("capitolo: il riquadro porta al player alla battuta 32 del tenore, con link chiari e comodi da toccare", async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.goto(CAP);
  const box = page.locator("#difficili-repertorio");
  await expect(box.locator("h3")).toHaveText("Nel repertorio");
  await expect(box).toContainText("alla battuta 32 della nostra edizione di studio");
  const player = box.locator("a[data-repertorio=player]");
  await expect(player).toHaveText(/Ascolta e studia nel player da battuta 32/);
  await expect(player).toHaveAttribute("href", "/player/ave-verum-corpus-mozart/?battuta=32&voce=T");
  // la pagina di destinazione esiste
  expect((await page.request.get("/player/ave-verum-corpus-mozart/")).status()).toBe(200);
  // il video si linka solo quando e' gia' pubblico: se c'e', apre YouTube al secondo giusto in una nuova scheda
  const video = box.locator("a[data-repertorio=video]");
  if (await video.count()) await expect(video).toHaveAttribute("href", /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}&t=\d+s$/);
  else await expect(box.locator(".repertorio__nota time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);
  // ogni link che apre una nuova scheda ha rel=noopener; ogni link si tocca comodamente (>= 44 px di altezza)
  for (const a of await page.locator(".repertorio a, .scopri a").all()) {
    if ((await a.getAttribute("target")) === "_blank") expect(await a.getAttribute("rel")).toContain("noopener");
    const b = await a.boundingBox();
    expect(b.height, await a.textContent()).toBeGreaterThanOrEqual(43.5);
  }
  await expect(page.locator(".scopri h2")).toHaveText("Continua a scoprire");
  await expect(page.locator(".scopri a[href='/coro/']")).toBeVisible();
  expect(errori).toEqual([]);
});

test.describe("player: partenza dall'indirizzo", () => {
  test.beforeEach(async ({ context }) => { await intercettaAudio(context); });

  test("?battuta=4&voce=T: testina all'inizio della battuta 4, evidenziata, tenore scelto, nessuna riproduzione", async ({ page }) => {
    const errori = raccogliErrori(page);
    await apriPlayer(page, "/player/_prova/?debug&battuta=4&voce=T");
    const i = SYNC.battute.findIndex((b) => b.numero === "4");
    await expect(page.locator("[data-seek]")).toHaveAttribute("data-measure", "4");
    await expect(page.locator("[data-score] g.measure").nth(SYNC.battute[i].m)).toHaveClass(/is-current/);
    await expect(page.locator("[data-status]")).toHaveText(/battuta 4/);
    await expect(page.locator("[data-myvoice-select]")).toHaveValue("tenore");
    const st = await page.evaluate(() => ({ playing: window.__study.engine.playing, pos: window.__study.engine.pausedPos }));
    expect(st.playing).toBe(false);
    expect(st.pos).toBeCloseTo(SYNC.battute[i].t, 2);
    await expect(page.locator("[data-play]")).toHaveAttribute("aria-pressed", "false");
    expect(errori).toEqual([]);
  });

  for (const q of ["battuta=abc", "battuta=99", "battuta=0&voce=ZZ"]) {
    test(`valori non validi (${q}): si ignorano, il player parte dall'inizio come sempre`, async ({ page }) => {
      const errori = raccogliErrori(page);
      await apriPlayer(page, `/player/_prova/?debug&${q}`);
      expect(await page.evaluate(() => window.__study.engine.pausedPos)).toBe(0);
      await expect(page.locator("[data-myvoice-select]")).toHaveValue("soprano");
      expect(errori).toEqual([]);
    });
  }
});
