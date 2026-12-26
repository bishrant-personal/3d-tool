// node scripts/models/phones-doc.mjs: writes docs/PHONES.md from phones.json, the table every phone stand is measured with.
import { readFileSync, writeFileSync } from "node:fs";
const d = JSON.parse(readFileSync(new URL("./phones.json", import.meta.url), "utf8")), link = (s) => { const [k, id] = s.split(":"), u = d.sources[k]; if (!u) throw new Error(`no source ${s}`); return `[page](${u.replace("{id}", id)})`; };
const GROUPS = [["Small, up to 72 mm wide", (w) => w <= 72], ["Middle, 72 to 76 mm wide", (w) => w > 72 && w <= 76], ["Large, more than 76 mm wide", (w) => w > 76]];
const table = (rows) => ["| Model | Height | Width | Thickness | With camera | Weight | Source |", "|---|---|---|---|---|---|---|", ...rows.map(([brand, name, l, w, t, g, s, cam]) => `| ${name.startsWith(brand) || brand === "Apple" ? name : `${brand} ${name}`} | ${l} | ${w} | ${t} | ${cam ?? "-"} | ${g} | ${link(s)} |`)].join("\n");
writeFileSync(new URL("../../docs/PHONES.md", import.meta.url), `# Phones the stands are measured with

${d.phones.length} phones and ${d.tablets.length} tablets, sizes in mm and weight in g, read on ${d.read}. Every phone stand is checked with all of them, upright and sideways, bare and in a case that adds 3 mm at the back and sides. The slot is 15.6 mm deep, so one size of stand fits all three groups.

Apple and Pixel sizes were read on the makers' pages. The others come from search summaries of the makers' pages, so check yours if it is a tight fit. The check takes 4.5 mm for every camera, a little more than the thickest one published here.

${GROUPS.map(([n, is]) => `## ${n}\n\n${table(d.phones.filter((p) => is(p[3])))}`).join("\n\n")}

## Tablets

${table(d.tablets)}
`);
