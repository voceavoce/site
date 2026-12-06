// Pagine capitolo di /teoria/<id>/: il calcolo degli URL e dei metadati sta qui, come per le schede-brano.
import { routeUrl } from "../_data/routes.js";
import { collegamentiRepertorio } from "../_lib/teoria.js";

export default {
  eleventyComputed: {
    lang: () => "it",
    routeSection: () => "theory",
    routeSlug: (d) => d.cap.id,
    soloLingua: () => true,
    // finche' non e' «pubblicato» (rivisto dall'utente) la pagina e' fuori dagli indici dei motori di ricerca e dalla sitemap
    noindex: (d) => d.cap.stato_revisione !== "pubblicato",
    title: (d) => `${d.cap.titolo} · Teoria`,
    description: (d) => d.cap.descrizione,
    permalink: (d) => `${routeUrl("it", "theory", d.cap.id)}index.html`,
    // collegamenti dei riquadri «Nel repertorio» (video al punto giusto, player alla battuta, scheda): per id di sezione
    repertori: (d) => Object.fromEntries(d.cap.sezioni.filter((s) => s.repertorio?.brano).map((s) => [s.id, collegamentiRepertorio(s.repertorio, {
      piece: d.catalog.perSlug[s.repertorio.brano],
      sync: d.studio.items[s.repertorio.brano]?.sync ?? null,
      playerLinked: !!d.studio.linked[s.repertorio.brano],
      perCompositore: d.catalog.perCompositore,
      url: (sezione, slug) => routeUrl("it", sezione, slug),
    })])),
  },
};
