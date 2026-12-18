const paint = ["Gallon", "Quarter", "Pound"];
const distemper = ["Bucket", "Gallon", "Quarter"];

// These categories have explicit store rules. Other categories use suggestions.
export function fixedSizes(name?: string): readonly string[] {
  switch (name?.trim().toLowerCase()) {
    case "paint":
    case "oil":
    case "paint oil":
    case "oil paint":
      return paint;
    case "distemper":
    case "sheet":
      return distemper;
    default:
      return [];
  }
}

const brushes = [
  "0.5 inch",
  "1 inch",
  "1.5 inch",
  "2 inch",
  "2.5 inch",
  "3 inch",
  "4 inch",
  "5 inch",
];
const rollers = ["2 inch", "4 inch", "6 inch", "7 inch", "9 inch", "12 inch"];
const liquids = ["250 ml", "500 ml", "1 L", "4 L"];
const powders = ["100 g", "250 g", "500 g", "1 kg", "5 kg"];
const putty = ["1 kg", "5 kg", "10 kg", "20 kg", "25 kg"];
const primer = ["Quarter", "Gallon", "Bucket", "1 L", "4 L", "16 L"];
const suggestions: Record<string, readonly string[]> = {
  brush: brushes,
  brushes: brushes,
  "paint brushes": brushes,
  roller: rollers,
  rollers: rollers,
  "roll buff": rollers,
  "stick roller": ["2 ft", "4 ft", "6 ft", "8 ft", "12 ft"],
  "brushes, rollers & tools": [
    "1 inch",
    "2 inch",
    "3 inch",
    "4 inch",
    "6 inch",
    "9 inch",
    "Piece",
  ],
  "paint remover": ["250 ml", "400 ml", "450 ml", "500 ml", "1 L", "4 L"],
  "paint spray": ["200 ml", "300 ml", "400 ml", "450 ml", "500 ml"],
  "spray paint": ["200 ml", "300 ml", "400 ml", "450 ml", "500 ml"],
  "wall putty": putty,
  "wall putty & fillers": putty,
  neel: ["10 g", "25 g", "50 g", "100 g", "250 g", "500 g", "1 kg"],
  chuna: ["1 kg", "5 kg", "10 kg", "20 kg", "25 kg", "50 kg"],
  gilo: powders,
  "red ox": powders,
  sunehri: ["10 g", "25 g", "50 g", "100 g", "250 g", "500 g"],
  turpentine: [...liquids, "5 L", "20 L"],
  "thinners & solvents": [...liquids, "5 L", "20 L"],
  tanker: ["1 L", "5 L", "10 L", "20 L"],
  sealer: primer,
  primer: primer,
  "primers & sealers": primer,
  "primer interior": primer,
  "primer exterior": primer,
  "red oxide primer": ["Quarter", "Gallon", "1 L", "4 L", "16 L"],
  "synthetic varnish": [...liquids, "Quarter", "Gallon"],
  "wood stains & varnishes": liquids,
  "interior emulsion": distemper,
  "exterior paint": distemper,
  "enamel paint": ["Quarter", "Gallon", "250 ml", "500 ml", "1 L", "4 L"],
  waterproofing: ["1 kg", "5 kg", "20 kg", "1 L", "4 L", "16 L"],
  "tints & colorants": ["50 ml", "100 ml", "250 ml", "500 ml", "1 L"],
};
export function categorySizes(name?: string): readonly string[] {
  const fixed = fixedSizes(name);
  const key = name?.trim().toLowerCase() ?? "";
  return fixed.length
    ? fixed
    : Object.hasOwn(suggestions, key)
      ? suggestions[key]
      : [];
}

// The dimension printed on a tool is not a pack capacity.
export function packDefaults(size: string): {
  symbol: string;
  capacity: number | "";
  measured: boolean;
} {
  const match = /^(\d+(?:\.\d+)?)\s*(ml|l|g|kg)(?:\s+(?:tin|can|bottle|pack|bag|bucket|jar|drum|box|pouch|tub))?$/i.exec(size.trim());
  if (match) {
    const unit = match[2].toLowerCase();
    return {
      symbol: unit.endsWith("g") ? "kg" : "L",
      capacity: Number(match[1]) / (unit === "g" || unit === "ml" ? 1000 : 1),
      measured: true,
    };
  }
  if (/^(bucket|quarter|gallon|pound)$/i.test(size))
    return {
      symbol: size.toLowerCase() === "pound" ? "kg" : "L",
      capacity: "",
      measured: false,
    };
  return {
    symbol: "pc",
    capacity: 1,
    measured: /\b(inch|ft|piece)$/i.test(size),
  };
}
