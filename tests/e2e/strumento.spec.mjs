// Strumento di allenamento (/teoria/strumento/) come lo usa chi lo apre: tasti col tocco/mouse/tastiera, intervalli, nomi, nota
// lunga, metronomo, schermo intero, indirizzo. Niente orologio simulato: il metronomo corre sul clock audio vero.
import { expect, test } from "@playwright/test";

const URL = "/teoria/strumento/";
const tasto = (page, midi) => page.locator(`.strumento .tasto[data-midi="${midi}"]`);

async function pronto(page, indirizzo = URL) {
  await page.addInitScript(() => {
    window.__note = [];
    document.addEventListener("voceavoce:strumento-nota", (e) => window.__note.push(e.detail));
    window.__pronto = new Promise((ok) => document.addEventListener("voceavoce:strumento-pronto", ok, { once: true }));
  });
  await page.goto(indirizzo);
  await expect(page.locator("[data-strumento]")).toBeVisible();
  await page.evaluate(() => window.__pronto);                       // i campioni del pianoforte sono caricati
}
async function premiMouse(page, midi, trattieni = false) {
  await tasto(page, midi).scrollIntoViewIfNeeded();
  const b = await tasto(page, midi).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height - 6);   // in basso: i tasti neri non coprono, e ci sono i nomi
  await page.mouse.down();
  if (!trattieni) await page.mouse.up();
}

test("tastiera: 2 ottave da Do3 (25 tasti), nomi in italiano e controlli accessibili", async ({ page }) => {
  await pronto(page);
  await expect(page.locator(".strumento .tasto")).toHaveCount(25);
  await expect(page.locator(".strumento .tasto--bianco")).toHaveCount(15);
  await expect(page.locator(".strumento .tasto--nero")).toHaveCount(10);
  await expect(page.locator(".strumento .tasto__nome")).toHaveText(["Do3", "Re", "Mi", "Fa", "Sol", "La", "Si", "Do4", "Re", "Mi", "Fa", "Sol", "La", "Si", "Do5"]);
  await expect(tasto(page, 61)).toHaveAttribute("aria-label", "Do♯4");
  await expect(page.locator("[data-ottave='2']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-nomi='it']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-metro-pannello]")).toBeHidden();
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);
});

test("su un computer normale la tastiera sta tutta a vista, senza scorrere", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await pronto(page);
  const b = await page.locator(".strumento__svg").boundingBox();
  expect(b.y + b.height).toBeLessThanOrEqual(720);
  await page.locator("[data-metro]").click();                        // anche col pannello del metronomo aperto
  const m = await page.locator(".strumento__svg").boundingBox();
  expect(m.y + m.height).toBeLessThanOrEqual(720);
  expect(m.height).toBeGreaterThan(120);
});

test("ottave e punto di partenza: si scelgono, non escono dai campioni, e l'indirizzo li ricorda", async ({ page }) => {
  await pronto(page);
  await page.locator("[data-ottave='3']").click();
  await expect(page.locator(".strumento .tasto")).toHaveCount(37);
  await page.locator("[data-ottave='4']").click();
  await expect(page.locator(".strumento .tasto")).toHaveCount(49);
  await expect(page).toHaveURL(/ottave=4/);
  await page.locator("[data-da='60']").click();                       // da Do4 al massimo 3 ottave: il 4 si riporta a 3
  await expect(page.locator(".strumento .tasto")).toHaveCount(37);
  await expect(page.locator("[data-ottave='4']")).toBeDisabled();
  await expect(page.locator("[data-ottave='3']")).toHaveAttribute("aria-pressed", "true");
  await page.locator("[data-da='36']").click();
  await expect(page.locator("[data-ottave='4']")).toBeEnabled();
  await page.locator("[data-ottave='1']").click();
  await expect(page.locator(".strumento .tasto")).toHaveCount(13);
  await expect(tasto(page, 36)).toBeVisible();
});

test("nomi delle note: Do Re Mi, C D E oppure niente", async ({ page }) => {
  await pronto(page);
  await page.locator("[data-nomi='en']").click();
  await expect(page.locator(".strumento .tasto__nome").first()).toHaveText("C3");
  await expect(page.locator(".strumento .tasto__nome").nth(4)).toHaveText("G");
  await page.locator("[data-nomi='no']").click();
  await expect(page.locator(".strumento .tasto__nome")).toHaveCount(0);
  await expect(page).toHaveURL(/nomi=no/);
});

test("suona: il tasto si accende finche' e' premuto e annuncia la nota; accordi con piu' dita", async ({ page }) => {
  await pronto(page);
  await premiMouse(page, 60, true);
  await expect(tasto(page, 60)).toHaveClass(/tasto--suona/);
  expect(await page.evaluate(() => window.__note)).toEqual([{ midi: 60, strumento: "pianoforte" }]);
  await page.mouse.up();
  await expect(tasto(page, 60)).not.toHaveClass(/tasto--suona/);
  // due dita: due eventi di puntatore con id diversi
  await tasto(page, 48).dispatchEvent("pointerdown", { pointerId: 11, bubbles: true });
  await tasto(page, 52).dispatchEvent("pointerdown", { pointerId: 12, bubbles: true });
  await expect(page.locator(".strumento .tasto--suona")).toHaveCount(2);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 11 })));
  await expect(tasto(page, 48)).not.toHaveClass(/tasto--suona/);
  await expect(tasto(page, 52)).toHaveClass(/tasto--suona/);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 12 })));
  await expect(page.locator(".strumento .tasto--suona")).toHaveCount(0);
});

test("intervallo: due tasti danno numeri 1 e 2 e la frase; il terzo tocco ricomincia; l'indirizzo lo ricorda", async ({ page }) => {
  await pronto(page);
  await premiMouse(page, 60);
  await expect(page.locator("[data-lettura]")).toContainText("Do4: nota di partenza");
  await premiMouse(page, 67);
  await expect(page.locator("[data-lettura]")).toHaveText("Do4 → Sol4 · sale di 7 semitoni · quinta giusta");
  await expect(page.locator(".strumento .tasto--nota")).toHaveCount(2);
  await expect(page.locator(".strumento .tasto__segno text")).toHaveText(["1", "2"]);
  await expect(page).toHaveURL(/note=60%2C67/);
  await premiMouse(page, 64);
  await expect(page.locator(".strumento .tasto--nota")).toHaveCount(1);
  await expect(page.locator("[data-lettura]")).toContainText("Mi4: nota di partenza");
  await premiMouse(page, 55);
  await expect(page.locator("[data-lettura]")).toContainText("Mi4 → Sol3 · scende di 9 semitoni · sesta maggiore");
});

test("tastiera del computer: A W S E D... suonano i tasti dal primo bianco", async ({ page }) => {
  await pronto(page);
  await page.keyboard.down("a");
  await expect(tasto(page, 48)).toHaveClass(/tasto--suona/);
  await page.keyboard.down("w");
  await expect(tasto(page, 49)).toHaveClass(/tasto--suona/);
  await page.keyboard.up("a");
  await page.keyboard.up("w");
  await expect(page.locator(".strumento .tasto--suona")).toHaveCount(0);
  expect((await page.evaluate(() => window.__note)).map((n) => n.midi)).toEqual([48, 49]);
});

test("tastiera: frecce per spostarsi, Invio per suonare (un solo punto di sosta con Tab)", async ({ page }) => {
  await pronto(page);
  expect(await page.locator('.strumento .tasto[tabindex="0"]').count()).toBe(1);
  await tasto(page, 48).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tasto(page, 49)).toBeFocused();
  await page.keyboard.press("End");
  await expect(tasto(page, 72)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(tasto(page, 48)).toBeFocused();
  await page.keyboard.down("Enter");
  await expect(tasto(page, 48)).toHaveClass(/tasto--suona/);
  await page.keyboard.up("Enter");
  await expect(tasto(page, 48)).not.toHaveClass(/tasto--suona/);
  expect((await page.evaluate(() => window.__note)).at(-1)).toEqual({ midi: 48, strumento: "pianoforte" });
});

test("nota lunga: l'organo resta acceso finche' non si tocca di nuovo; un altro tasto lo sostituisce", async ({ page }) => {
  await pronto(page);
  const organo = page.waitForResponse((r) => r.url().includes("organo.mp3"));
  await page.locator("[data-bordone]").click();
  await organo;
  await page.waitForTimeout(1200);                                  // decodifica
  await premiMouse(page, 60);
  await expect(tasto(page, 60)).toHaveClass(/tasto--suona/);        // anche dopo aver rilasciato il tasto
  expect((await page.evaluate(() => window.__note)).at(-1)).toEqual({ midi: 60, strumento: "organo" });
  await premiMouse(page, 67);
  await expect(tasto(page, 60)).not.toHaveClass(/tasto--suona/);
  await expect(tasto(page, 67)).toHaveClass(/tasto--suona/);
  await premiMouse(page, 67);
  await expect(page.locator(".strumento .tasto--suona")).toHaveCount(0);
  await page.locator("[data-bordone]").click();
  await expect(page.locator("[data-bordone]")).toHaveAttribute("aria-pressed", "false");
});

test("metronomo: si accende, batte (accento al primo), si regola, cambia metro e prende il tempo dai tocchi", async ({ page }) => {
  await pronto(page);
  await page.locator("[data-metro]").click();
  await expect(page.locator("[data-metro-pannello]")).toBeVisible();
  await expect(page.locator("[data-battiti] span")).toHaveCount(4);
  await page.locator("[data-bpm-range]").fill("200");
  await expect(page.locator("[data-bpm-val]")).toHaveText("200");
  await expect(page.locator("[data-andamento]")).toHaveText("Presto");
  const visti = new Set();
  for (let i = 0; i < 40 && visti.size < 3; i++) {                   // a 200 al minuto un battito ogni 0,3 s
    const si = await page.locator("[data-battiti] span.si").textContent().catch(() => null);
    if (si) visti.add(si);
    await page.waitForTimeout(80);
  }
  expect(visti.size).toBeGreaterThanOrEqual(3);                      // l'indicatore si muove davvero
  await page.locator("[data-bpm='-5']").click();
  await expect(page.locator("[data-bpm-val]")).toHaveText("195");
  await page.locator("[data-bpm='1']").click();
  await expect(page.locator("[data-bpm-val]")).toHaveText("196");
  await page.locator("[data-batt='3']").click();
  await expect(page.locator("[data-battiti] span")).toHaveCount(3);
  await expect(page).toHaveURL(/metro=1/);
  // cinque tocchi a 500 ms l'uno, con i timer della pagina (i clic di Playwright non sono cosi' regolari): 120 al minuto
  await page.evaluate(async () => {
    const b = document.querySelector("[data-tap]");
    for (let i = 0; i < 5; i++) { b.click(); await new Promise((r) => setTimeout(r, 500)); }
  });
  const bpm = Number(await page.locator("[data-bpm-val]").textContent());
  expect(bpm).toBeGreaterThanOrEqual(112); expect(bpm).toBeLessThanOrEqual(128);
  await expect(page.locator("[data-andamento]")).toHaveText(/Moderato|Allegro/);
  await page.locator("[data-metro]").click();
  await expect(page.locator("[data-metro-pannello]")).toBeHidden();
});

test("premere sul nome del tasto o sul numero 1/2 suona come premere il tasto", async ({ page }) => {
  await pronto(page);
  const nome = page.locator(".strumento .tasto__nome").first();            // «Do3», scritto sopra il tasto 48
  const b = await nome.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  expect((await page.evaluate(() => window.__note)).map((n) => n.midi)).toEqual([48]);
  const segno = page.locator(".strumento .tasto__segno circle").first();    // il cerchio col numero 1 sul tasto appena scelto
  const c = await segno.boundingBox();
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
  expect((await page.evaluate(() => window.__note)).map((n) => n.midi)).toEqual([48, 48]);
});

test("dalla lezione: «Provala sulla tastiera» apre lo strumento con le note della clip", async ({ page }) => {
  await page.goto("/teoria/intervalli/");
  const link = page.locator('li:has(figure.tastiera[data-clip="mel-su-quinta"]) a.clip__prova').first();
  await expect(link).toHaveAttribute("href", "/teoria/strumento/?note=60,67");
  await expect(link).toContainText("Provala sulla tastiera");
  await link.click();
  await expect(page.locator("[data-strumento]")).toBeVisible();
  await expect(page.locator("[data-lettura]")).toHaveText("Do4 → Sol4 · sale di 7 semitoni · quinta giusta");
  await expect(page.locator(".strumento .tasto--nota")).toHaveCount(2);
});

test("«Come ti alleni» rimanda allo strumento, e l'indice di teoria lo presenta", async ({ page }) => {
  await page.goto("/teoria/intervalli/");
  await page.locator("#allenarsi a.btn").click();
  await expect(page).toHaveURL(/\/teoria\/strumento\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tastiera di allenamento");
  await page.goto("/teoria/");
  await expect(page.locator('a[href="/teoria/strumento/"]')).toBeVisible();
});

test("indirizzi: note, metronomo e nome delle note si leggono dall'indirizzo; valori sbagliati si ignorano", async ({ page }) => {
  await pronto(page, `${URL}?note=60,66&nomi=en&metro=1&bpm=96&batt=3`);
  await expect(page.locator("[data-lettura]")).toHaveText("C4 → F♯4 · sale di 6 semitoni · tritono");
  await expect(page.locator("[data-bpm-val]")).toHaveText("96");
  await expect(page.locator("[data-battiti] span")).toHaveCount(3);
  await expect(page.locator("[data-stato]")).toContainText("parte al primo tocco");   // nessun audio da solo
  const p2 = await page.context().newPage();
  await p2.goto(`${URL}?ottave=99&da=7&bpm=boh&note=abc`);
  await expect(p2.locator("[data-strumento]")).toBeVisible();
  await expect(p2.locator(".strumento .tasto")).toHaveCount(49);                  // da=7 non valido: Do3; ottave=99: il massimo da Do3 (4)
});

test("schermo intero: entra, la tastiera resta usabile, Esc o Esci tornano indietro", async ({ page }) => {
  await pronto(page);
  await page.locator("[data-pieno]").click();
  await expect(page.locator("[data-strumento]")).toHaveAttribute("data-pieno", "1");
  await expect(page.locator("[data-esci]")).toBeVisible();
  await expect(page.locator(".strumento .tasto")).toHaveCount(25);
  const alto = (await page.locator(".strumento__svg").boundingBox()).height;
  expect(alto).toBeGreaterThan(150);
  await premiMouse(page, 60);
  expect((await page.evaluate(() => window.__note)).at(-1).midi).toBe(60);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-strumento]")).not.toHaveAttribute("data-pieno", /.*/);
  await page.locator("[data-pieno]").click();
  await page.locator("[data-esci]").click();
  await expect(page.locator("[data-strumento]")).not.toHaveAttribute("data-pieno", /.*/);
  await expect(page.locator("[data-pieno]")).toBeVisible();
});

test.describe("telefono", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("in verticale invita a ruotare e la tastiera sta nello schermo, senza scorrimento orizzontale", async ({ page }) => {
    await pronto(page);
    await expect(page.locator(".strumento__ruota")).toBeVisible();
    const b = await page.locator(".strumento__svg").boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(390);
    expect(b.width).toBeGreaterThan(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await tasto(page, 60).tap();
    expect((await page.evaluate(() => window.__note)).at(-1).midi).toBe(60);
  });
});

test.describe("telefono in orizzontale, a schermo intero", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test("la tastiera prende lo schermo e i comandi non la coprono", async ({ page }) => {
    await pronto(page);
    await page.locator("[data-pieno]").click();
    await expect(page.locator(".strumento__ruota")).toBeHidden();
    const b = await page.locator(".strumento__svg").boundingBox();
    expect(b.width).toBeGreaterThan(780);
    expect(b.y + b.height).toBeLessThanOrEqual(390 + 1);
    expect(b.height).toBeGreaterThan(120);
    await tasto(page, 62).tap();
    expect((await page.evaluate(() => window.__note)).at(-1).midi).toBe(62);
  });
});

test.describe("senza JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("la pagina dice che serve JavaScript e rimanda ai capitoli", async ({ page }) => {
    await page.goto(URL);
    await expect(page.locator("[data-strumento]")).toBeHidden();
    await expect(page.locator("noscript")).toHaveCount(1);
    await expect(page.getByRole("link", { name: /Tutti i capitoli/ })).toBeVisible();
  });
});
