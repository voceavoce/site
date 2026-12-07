// Indice di /teoria/: fuori dagli indici dei motori di ricerca (e dalla sitemap) finche' nessun capitolo e' «pubblicato».
export default {
  eleventyComputed: {
    noindex: (d) => !d.teoria.capitoli.some((c) => c.stato_revisione === "pubblicato"),
  },
};
