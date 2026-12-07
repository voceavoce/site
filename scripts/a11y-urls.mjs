// Elenco di pagine campione per pa11y-ci: home e ricerca nelle 5 lingue, un indice (/autori/), la teoria (indice, tutti i
// capitoli, strumento) + le prime 3 schede in _site/brani/.
// Uso: node scripts/a11y-urls.mjs [base-url] [cartella-output]  -> scrive node_modules/.cache/pa11yci.json
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Pagine dei capitoli di teoria in ordine di capitolo (content/teoria/*.json): ogni capitolo nuovo entra da solo nel controllo. */
export function capitoliTeoria(dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/teoria")) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => n.endsWith(".json"))
    .map((n) => JSON.parse(readFileSync(path.join(dir, n), "utf8")))
    .sort((a, b) => a.ordine - b.ordine)
    .map((c) => `/teoria/${c.id}/`);
}

export function sampleUrls(base = "http://localhost:8080", site = "_site") {
  const paths = ["/", "/en/", "/es/", "/de/", "/fr/", "/cerca/", "/en/search/", "/es/buscar/", "/de/suche/", "/fr/recherche/", "/autori/", "/teoria/", ...capitoliTeoria(), "/teoria/strumento/"];
  const dir = path.join(site, "brani");
  if (existsSync(dir)) {
    const schede = readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(path.join(dir, d.name, "index.html")))
      .map((d) => d.name)
      .sort()
      .slice(0, 3);
    for (const s of schede) paths.push(`/brani/${s}/`);
  }
  // Player di studio con dati di prova (assente nella build di produzione)
  if (existsSync(path.join(site, "player/_prova/index.html"))) paths.push("/player/_prova/");
  // ...e il primo player reale (in produzione solo i brani gia' pubblicati), in italiano e in inglese
  const reali = existsSync(path.join(site, "player")) ? readdirSync(path.join(site, "player"), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("_")).map((d) => d.name).sort() : [];
  if (reali.length) paths.push(`/player/${reali[0]}/`, `/en/player/${reali[0]}/`);
  return paths.map((p) => base.replace(/\/$/, "") + p);
}

// Nel player il pannello di caricamento si chiude in dissolvenza: se axe fotografa in quei 300 ms, il testo semitrasparente
// risulta a basso contrasto (rosso intermittente, deploy del 28/11). Si analizza la pagina solo a pannello chiuso.
export function pa11yEntry(url) {
  if (!new URL(url).pathname.includes("/player/")) return url;
  return { url, actions: ["wait for element [data-loader].is-done[hidden] to be added"] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const urls = sampleUrls(process.argv[2], process.argv[3]);
  const config = {
    defaults: {
      runners: ["axe"],
      // frame-tested: l'iframe di YouTube (youtube-nocookie.com) e' cross-origin, axe non puo' entrarci
      // e lo segnala come "non testato": non e' un difetto del sito.
      ignore: ["frame-tested"],
      // La partitura di Verovio e' una figura (SVG con role="img"): il suo testo (nomi delle voci, sillabe) non ha uno
      // sfondo calcolabile e axe lo segnala come "da rivedere". Il colore e' var(--text) su var(--surface).
      // I simboli ★ ☆ ○ delle stelle e delle medaglie (/teoria/) sono glifi: axe non sa calcolarne il contrasto («nonBmp», da
      // rivedere). Colore: var(--accent) o var(--muted) su var(--surface), >= 7:1 (verificato a mano); l'informazione e' sempre
      // anche a parole (aria-label «2 stelle su 3», «ottenuta/da ottenere»).
      // Stessa ragione per la tastiera dello strumento di allenamento (.strumento__svg): nomi dei tasti e numeri 1-2 sono SVG su SVG, axe non
      // calcola lo sfondo (15 falsi errori in CI). Colori gia' misurati sotto; nome del tasto #1c2233 su bianco 15.4:1, su tasto scelto #ffc24d 9.9:1, su tasto che suona #ff8a1f 6.7:1.
      // Anche la tastiera della teoria (.tastiera__svg): axe non sa leggere lo sfondo dei cerchi/tasti SVG. Misurato a mano:
      // numero bianco su #121a2c 17,4:1; nome del tasto (vedi sotto) (la didascalia e' testo HTML ed e' controllata).
      // Le figure di notazione dei capitoli (figure.figura, SVG verovio) sono <img> con alt: axe le controlla come immagini e
      // non entra nell'SVG, quindi NON servono esclusioni. Contrasto misurato (07/12/2026): note e righi #000 su carta #fff 21:1,
      // nota evidenziata #b3261e su #fff 6,54:1 (oggetto grafico, soglia 3:1); la carta resta bianca anche nel tema scuro.
      hideElements: ".score-scroll svg, .stelle, .medaglia__segno, .tastiera__svg, .strumento__svg",
      standard: "WCAG2AA",
      timeout: 60000,
      chromeLaunchConfig: {
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
      },
    },
    urls: urls.map(pa11yEntry),
  };
  mkdirSync("node_modules/.cache", { recursive: true });
  writeFileSync("node_modules/.cache/pa11yci.json", JSON.stringify(config, null, 2) + "\n");
  console.log(`pa11y: ${urls.length} pagine\n  ` + urls.join("\n  "));
}
