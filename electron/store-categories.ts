export const storeCategories = [
  "Paint",
  "Distemper",
  "Brushes",
  "Paint Oil",
  "Neel",
  "Chuna",
  "Turpentine",
  "Gilo",
  "Roller",
  "Roll Buff",
  "Stick Roller",
  "Paint Spray",
  "Wall Putty",
  "Sunehri",
  "Sealer",
  "Tanker",
  "Primer",
  "Primer Interior",
  "Primer Exterior",
  "Red Ox",
  "Red Oxide Primer",
  "Paint Remover",
  "Synthetic Varnish",
];
const rank = new Map(storeCategories.map((name, i) => [name.toLowerCase(), i]));
export function orderedCategories<T extends { name: string }>(categories: T[]) {
  const priority = (c: T) => rank.get(c.name.trim().toLowerCase()) ?? rank.size;
  // Keep the existing alphabetical order for other store categories.
  return [...categories].sort((a, b) => priority(a) - priority(b));
}
