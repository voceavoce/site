// Pagine capitolo di /teoria/<id>/: il calcolo degli URL e dei metadati sta qui, come per le schede-brano.
import { routeUrl } from "../_data/routes.js";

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
  },
};
