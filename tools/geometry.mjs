import { models, fixture, screens } from "../art/models.mjs";
import { writeFileSync } from "node:fs";
const objects = Object.entries(fixture).map(([key, v]) => [key, key.replace(/[0-9]+$/, ""), ...v]);
// Preserve the authored base colour. The UE material handles scene lighting.
for (const list of Object.values(models))
  for (const t of list) {
    const [col, x, y, z, a, b, c, d, e, f] = t;
    const nx = (b - y) * (f - z) - (c - z) * (e - y),
      ny = (c - z) * (d - x) - (a - x) * (f - z),
      nz = (a - x) * (e - y) - (b - y) * (d - x);
    const len = Math.hypot(nx, ny, nz);
    if (!len) throw Error("Degenerate geometry");
    if (!/^!?[0-9a-fA-F]{6}$/.test(col)) throw Error("Invalid vertex colour");
  }
writeFileSync(process.argv[2], JSON.stringify({ models, objects, screens }));
