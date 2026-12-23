/* Estrae il Danubio dalle tessere vettoriali, per scavare il letto nel terreno. Scrive research/osm/duna.json (anelli in metri locali) */
import { pathToFileURL } from "node:url"; import fs from "node:fs";
const base = process.cwd().replace(/\\/g, "/") + "/research/npm/node_modules/";
const { VectorTile } = await import(pathToFileURL(base + "@mapbox/vector-tile/index.js").href); const pbf = await import(pathToFileURL(base + "pbf/index.js").href); const Pbf = pbf.default || pbf.PbfReader || pbf.Pbf;
const RAD = Math.PI / 180, S = 1 / (2 * Math.PI * 6371008.8 * Math.cos(47.4975 * RAD)), mx = (l) => (l + 180) / 360, my = (l) => (1 - Math.log(Math.tan(Math.PI / 4 + (l * RAD) / 2)) / Math.PI) / 2, X = mx(19.05), Y = my(47.4975);
const url = (await (await fetch("https://tiles.openfreemap.org/planet")).json()).tiles[0], z = 13, n = 2 ** z, out = [];
const x0 = Math.floor((X - 9800 * S) * n), x1 = Math.floor((X + 8440 * S) * n), y0 = Math.floor((Y - 9800 * S) * n), y1 = Math.floor((Y + 6520 * S) * n);
for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
  const b = new Uint8Array(await (await fetch(url.replace("{z}", z).replace("{x}", x).replace("{y}", y))).arrayBuffer()), L = new VectorTile(new Pbf(b)).layers.water; if (!L) continue;
  for (let i = 0; i < L.length; i++) { const f = L.feature(i); if (f.properties.class !== "river" || f.properties.brunnel === "tunnel") continue; const rs = f.loadGeometry().map((r) => r.map((p) => [Math.round(((x + p.x / L.extent) / n - X) / S), Math.round((Y - (y + p.y / L.extent) / n) / S)])); const area = (r) => { let a = 0; for (let k = 0, j = r.length - 1; k < r.length; j = k++) a += r[j][0] * r[k][1] - r[k][0] * r[j][1]; return a / 2; }; for (const r of rs) if (Math.abs(area(r)) > 400) out.push({ hole: area(r) > 0 ? 1 : 0, r }); }
}
fs.writeFileSync("research/osm/duna.json", JSON.stringify(out)); console.log("anelli", out.length, "di cui buchi", out.filter((o) => o.hole).length);
