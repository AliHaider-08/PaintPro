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
  "Interior Wall Putty",
  "Exterior Wall Putty",
  "Sunehri",
  "Sealer",
  "Wall Sealer",
  "Tanker",
  "Interior Primer",
  "Exterior Primer",
  "Undercoat Primer",
  "Red Ox",
  "Paint Remover",
  "Varnish",
];
const rank = new Map(storeCategories.map((name, i) => [name.toLowerCase(), i]));
export function orderedCategories<T extends { name: string }>(categories: T[]) {
  const priority = (c: T) => rank.get(c.name.trim().toLowerCase()) ?? rank.size;
  // Keep the existing alphabetical order for other store categories.
  return [...categories].sort((a, b) => priority(a) - priority(b));
}
