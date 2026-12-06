// Dati della sezione /teoria/ (content/teoria/*.json), validati a build.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { caricaTeoria } from "../_lib/teoria.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
export default caricaTeoria(path.join(root, "content/teoria"), path.join(root, "src/static"));
