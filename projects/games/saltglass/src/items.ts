// Every item is drawn as a photogram: a pure silhouette, as if laid on sun-sensitive paper.
// Shapes are generated in code (no icon fonts, no external art).

export type Slot = "right" | "left" | "hat" | "coat" | "charm";
export type Item = {
  id: string; name: string; jp: string; slot: Slot; exposure: 0 | 1 | 2 | 3; weight: number;
  stats: { draw: number; ward: number; reach: number; brine: number }; lore: string; svg: string; isNew?: boolean;
};
export const EXPOSURE = ["3 min", "12 min", "40 min", "2 hr"];
export const EXPOSURE_NAME = ["Common", "Fine", "Rare", "Relic"];
export const SLOT_NAME: Record<Slot, string> = { right: "Right hand", left: "Left hand", hat: "Hat", coat: "Coat", charm: "Charm" };

const r = (() => { let s = 9; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const f = (n: number) => n.toFixed(1);

function fern() {
  let d = `<path d="M50 96 C48 70 46 45 52 8" stroke="#fff" stroke-width="2.2" fill="none"/>`;
  for (let i = 0; i < 15; i++) {
    const t = i / 14, y = 92 - t * 82, x = 50 - t * 2 + Math.sin(t * 3) * 1.5, len = 26 * Math.sin(Math.PI * (0.15 + t * 0.85)) + 3;
    for (const s of [-1, 1]) d += `<ellipse cx="${f(x + s * len / 2)}" cy="${f(y - 2)}" rx="${f(len / 2)}" ry="${f(2.6 - t)}" transform="rotate(${s * -22} ${f(x)} ${f(y)})"/>`;
  }
  return d;
}
function flower() {
  let d = "";
  for (let i = 0; i < 7; i++) d += `<ellipse cx="50" cy="28" rx="9" ry="20" transform="rotate(${i * (360 / 7)} 50 46)"/>`;
  return d + `<circle cx="50" cy="46" r="6" fill="#123a6b"/><circle cx="50" cy="46" r="3.5"/><path d="M50 52 Q54 75 47 97" stroke="#fff" stroke-width="2" fill="none"/>`;
}
function coral(x = 50, y = 96, a = -90, len = 24, depth = 0): string {
  if (depth > 5 || len < 4) return "";
  const rad = (a * Math.PI) / 180, x2 = x + Math.cos(rad) * len, y2 = y + Math.sin(rad) * len;
  let d = `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x2)}" y2="${f(y2)}" stroke="#fff" stroke-width="${f(5.5 - depth)}" stroke-linecap="round"/>`;
  d += coral(x2, y2, a - 18 - r() * 18, len * 0.74, depth + 1) + coral(x2, y2, a + 16 + r() * 18, len * 0.7, depth + 1);
  return d;
}
function shell() {
  let p = "M50 50";
  for (let t = 0; t < 4.2 * Math.PI; t += 0.15) { const rr = 1.6 * Math.exp(0.19 * t); p += ` L${f(50 + Math.cos(t) * rr)} ${f(50 + Math.sin(t) * rr)}`; }
  return `<path d="${p}" stroke="#fff" stroke-width="3" fill="none"/><path d="M50 50 ${p.slice(6)} Z" opacity=".55"/>`;
}
function skeletonLeaf() {
  let d = `<path d="M50 6 C80 30 82 70 50 94 C18 70 20 30 50 6Z" fill="none" stroke="#fff" stroke-width="2"/><line x1="50" y1="8" x2="50" y2="98" stroke="#fff" stroke-width="2"/>`;
  for (let i = 1; i < 9; i++) { const y = 10 + i * 9.5, w = 28 * Math.sin((i / 9) * Math.PI); d += `<path d="M50 ${y + 6} Q${50 - w * 0.6} ${y} ${50 - w} ${y - 6} M50 ${y + 6} Q${50 + w * 0.6} ${y} ${50 + w} ${y - 6}" stroke="#fff" stroke-width="1.1" fill="none"/>`; }
  return d;
}
const SHAPES: Record<string, string> = {
  fern: fern(),
  flower: flower(),
  coral: coral(),
  shell: shell(),
  leaf: skeletonLeaf(),
  key: `<circle cx="30" cy="30" r="17" fill="none" stroke="#fff" stroke-width="7"/><path d="M42 42 L84 84 M70 70 l8 -8 M78 78 l6 -6" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`,
  loupe: `<circle cx="40" cy="40" r="24" fill="none" stroke="#fff" stroke-width="6"/><circle cx="40" cy="40" r="20" opacity=".25"/><path d="M58 58 L88 88" stroke="#fff" stroke-width="10" stroke-linecap="round"/><path d="M30 30 A12 12 0 0 1 42 24" stroke="#fff" stroke-width="2.5" fill="none"/>`,
  feather: `<path d="M24 92 C38 60 58 22 82 8 C84 34 66 66 30 86 Z"/><path d="M20 98 L80 12" stroke="#123a6b" stroke-width="1.6"/>` + Array.from({ length: 9 }, (_, i) => `<path d="M${30 + i * 6} ${84 - i * 9} l${-6 - i} ${-3}" stroke="#123a6b" stroke-width="1"/>`).join(""),
  vial: `<rect x="42" y="6" width="16" height="9" rx="2"/><path d="M40 16 H60 V30 C76 40 78 74 66 88 C58 96 42 96 34 88 C22 74 24 40 40 30Z" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M28 66 C40 60 58 72 72 64 C72 78 66 90 50 92 C34 90 28 80 28 66Z"/><circle cx="44" cy="76" r="2.2" fill="#123a6b"/><circle cx="56" cy="82" r="1.6" fill="#123a6b"/>`,
  compass: `<circle cx="50" cy="54" r="34" fill="none" stroke="#fff" stroke-width="5"/><rect x="44" y="10" width="12" height="10" rx="3"/><path d="M50 26 L57 54 L50 82 L43 54Z"/><path d="M50 26 L57 54 L43 54Z" fill="#123a6b" opacity=".45"/>` + Array.from({ length: 12 }, (_, i) => `<line x1="50" y1="23" x2="50" y2="${i % 3 ? 27 : 30}" stroke="#fff" stroke-width="2" transform="rotate(${i * 30} 50 54)"/>`).join(""),
  pod: `<path d="M18 40 C18 20 82 20 82 40 C82 62 66 74 50 74 C34 74 18 62 18 40Z"/>` + [[50, 36], [36, 40], [64, 40], [44, 54], [58, 54], [50, 25]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="#123a6b"/>`).join("") + `<path d="M50 74 Q46 86 52 98" stroke="#fff" stroke-width="5" fill="none"/>`,
  knife: `<path d="M14 82 L52 44 C66 30 84 22 90 14 C88 30 74 48 60 56 L26 92 Z"/><path d="M8 90 L22 76 L30 84 L16 98 Z" opacity=".6"/><circle cx="20" cy="86" r="2" fill="#123a6b"/>`,
  lantern: `<path d="M38 12 H62 M50 4 V12" stroke="#fff" stroke-width="4"/><path d="M34 22 H66 L70 78 H30 Z" fill="none" stroke="#fff" stroke-width="4"/><path d="M36 22 H64 L68 78 H32Z" opacity=".3"/><ellipse cx="50" cy="52" rx="7" ry="13"/><rect x="28" y="78" width="44" height="8" rx="2"/><path d="M50 22 V78" stroke="#fff" stroke-width="1.5" opacity=".5"/>`,
  hat: `<ellipse cx="50" cy="66" rx="46" ry="12"/><path d="M28 64 C28 34 38 24 50 24 C62 24 72 34 72 64Z"/><path d="M28 56 H72" stroke="#123a6b" stroke-width="4"/>`,
  coat: `<path d="M34 10 L50 22 L66 10 L88 22 L80 52 L72 48 L74 94 H26 L28 48 L20 52 L12 22 Z"/><path d="M50 22 V94" stroke="#123a6b" stroke-width="2"/>` + [36, 52, 68].map((y) => `<circle cx="55" cy="${y}" r="2.4" fill="#123a6b"/>`).join(""),
};
const svg = (k: string) => `<svg viewBox="0 0 100 100" fill="#fff" aria-hidden="true">${SHAPES[k]}</svg>`;

export const ITEMS: Item[] = [
  { id: "knife", name: "Pruning Knife of Ebb", jp: "引潮の剪定刀", slot: "right", exposure: 2, weight: 180, stats: { draw: 8, ward: 2, reach: 3, brine: 5 }, lore: "Forged from a ship's nail. It cuts kelp cleanly only while the tide is going out.", svg: svg("knife") },
  { id: "loupe", name: "Salt Loupe", jp: "塩の拡大鏡", slot: "left", exposure: 1, weight: 90, stats: { draw: 2, ward: 1, reach: 9, brine: 4 }, lore: "Ground from the glass of a drowned greenhouse. Reveals the veins of things.", svg: svg("loupe"), isNew: true },
  { id: "fern", name: "Maidenhair Frond", jp: "鳥の足羊歯", slot: "charm", exposure: 0, weight: 4, stats: { draw: 1, ward: 4, reach: 2, brine: 6 }, lore: "The first plate in every herbarium. Keepers say it remembers the shape of rain.", svg: svg("fern") },
  { id: "vial", name: "Vial of Low Water", jp: "干潮の小瓶", slot: "left", exposure: 2, weight: 120, stats: { draw: 3, ward: 6, reach: 1, brine: 9 }, lore: "Bottled at the lowest tide of the century. Uncork it and the floor dries for a breath.", svg: svg("vial") },
  { id: "compass", name: "Drowned Compass", jp: "沈んだ羅針盤", slot: "charm", exposure: 3, weight: 210, stats: { draw: 2, ward: 7, reach: 8, brine: 7 }, lore: "Its needle points to whatever you have lost most recently.", svg: svg("compass"), isNew: true },
  { id: "shell", name: "Chambered Shell", jp: "室貝", slot: "charm", exposure: 1, weight: 60, stats: { draw: 1, ward: 5, reach: 2, brine: 8 }, lore: "Each chamber holds one year of sea. Do not count them aloud.", svg: svg("shell") },
  { id: "hat", name: "Wide Sun Hat", jp: "感光帽", slot: "hat", exposure: 0, weight: 150, stats: { draw: 0, ward: 4, reach: 1, brine: 2 }, lore: "Lined with blue paper. After a long day the brim shows the shape of the sky.", svg: svg("hat") },
  { id: "coat", name: "Oilcloth Coat", jp: "油布の外套", slot: "coat", exposure: 1, weight: 900, stats: { draw: 0, ward: 8, reach: 0, brine: 6 }, lore: "Stiff, cold, and never once wet inside.", svg: svg("coat") },
  { id: "lantern", name: "Bioluminous Lantern", jp: "夜光灯", slot: "left", exposure: 2, weight: 340, stats: { draw: 1, ward: 3, reach: 7, brine: 3 }, lore: "No flame. A jar of sea-sparks, fed on sugar water and quiet songs.", svg: svg("lantern") },
  { id: "key", name: "Greenhouse Key", jp: "温室の鍵", slot: "charm", exposure: 1, weight: 45, stats: { draw: 0, ward: 2, reach: 4, brine: 1 }, lore: "Opens a door that is now forty fathoms down.", svg: svg("key") },
  { id: "flower", name: "Pressed Sea-Aster", jp: "押し浜紫苑", slot: "charm", exposure: 0, weight: 2, stats: { draw: 2, ward: 3, reach: 1, brine: 5 }, lore: "Pressed between two tide tables. Smells faintly of iron.", svg: svg("flower") },
  { id: "coral", name: "Branch of Ghost Coral", jp: "幽霊珊瑚", slot: "right", exposure: 3, weight: 260, stats: { draw: 6, ward: 4, reach: 6, brine: 10 }, lore: "Bleached white long before it was printed. It prints itself.", svg: svg("coral") },
  { id: "feather", name: "Petrel Quill", jp: "海燕の羽根", slot: "right", exposure: 0, weight: 3, stats: { draw: 4, ward: 0, reach: 5, brine: 2 }, lore: "Writes in seawater. The words appear only when the page dries.", svg: svg("feather") },
  { id: "pod", name: "Lotus Seed Pod", jp: "蓮の実托", slot: "charm", exposure: 1, weight: 30, stats: { draw: 0, ward: 6, reach: 0, brine: 4 }, lore: "Six seeds, six islands. One seed is always missing.", svg: svg("pod") },
  { id: "leaf", name: "Skeleton Leaf", jp: "葉脈標本", slot: "charm", exposure: 2, weight: 1, stats: { draw: 3, ward: 2, reach: 3, brine: 3 }, lore: "Everything but the structure has been washed away. That is the point.", svg: svg("leaf") },
];
export const svgFor = svg;
