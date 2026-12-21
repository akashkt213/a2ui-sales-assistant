// Writes catalog.json from the zod schemas in src/catalog.ts. Run after
// changing a catalog component; catalog.test.ts fails until you do.
import { writeFileSync } from "node:fs";
import { buildCatalogJson } from "../src/catalog.ts";

const target = new URL("../catalog.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(buildCatalogJson(), null, 2)}\n`);
console.log(`wrote ${target.pathname}`);
