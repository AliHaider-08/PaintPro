// Quantities and capacities are stored in thousandths. Reject a partial
// thousandth of an output pack instead of rounding inventory up or down.
export function convertedQuantity(input: number, from: number, to: number) {
  if (![input, from, to].every(n => Number.isSafeInteger(n) && n > 0)) return 0;
  const total = BigInt(input) * BigInt(from);
  if (total % BigInt(to) !== 0n) return 0;
  const output = total / BigInt(to);
  return output <= 2147483647n ? Number(output) : 0;
}

const paint = ["Bucket", "Gallon", "Quarter", "Pound"];
const distemper = ["Bucket", "Gallon", "Quarter"];
const regmal = Array.from({length: 10}, (_, i) => `${i + 1} ft`);

// These categories have explicit store rules. Other categories use suggestions.
export function fixedSizes(name?: string): readonly string[] {
  switch (name?.trim().toLowerCase()) {
    case "stick roller":
      return ["2 ft", "3 ft"];
    case "regmal":
      return regmal;
    case "chonnatube":
      return ["Piece"];
    case "interior wall putty":
    case "exterior wall putty":
      return ["Quarter", "Gallon", "Bucket"];
    case "interior primer":
    case "exterior primer":
      return ["Gallon", "Quarter", "Bucket"];
    case "sunehri":
      return ["100 g", "200 g", "300 g", "500 g", "600 g", "700 g", "800 g", "900 g", "1000 g"];
    case "metallic finish":
    case "lacquer":
    case "undercoat primer":
    case "paint remover":
    case "thinner":
    case "thinners & solvents":
    case "matt finish":
      return ["Quarter", "Gallon"];
    case "aluminium paint":
      return ["Pound", "Quarter"];
    case "sealer":
    case "wall sealer":
    case "aqua stainmree":
      return ["Gallon", "Quarter"];
    case "sunrise flexi coat paint":
      return ["Gallon", "Bucket"];
    case "varnish":
      return ["Quarter", "Gallon", "Pound"];
    case "polyurethane varnish":
      return ["Quarter"];
    case "paint":
    case "oil":
    case "paint oil":
    case "oil paint":
      return paint;
    case "distemper":
    case "sheet":
    case "wethersheet":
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
const liquids = ["250 ml", "500 ml", "1 L", "4 L", "Bucket"];
const powders = ["100 g", "250 g", "500 g", "1 kg", "2 kg", "5 kg"];
const putty = ["500 g", "1 kg", "5 kg", "10 kg", "20 kg", "25 kg", "40 kg"];
const solvents = ["250 ml", "500 ml", "1 L", "4 L", "5 L", "10 L", "20 L", "Bucket"];
const varnish = ["Quarter", "Gallon", ...liquids];
const primer = ["Quarter", "Gallon", "Bucket", "1 L", "4 L", "16 L"];
const suggestions: Record<string, readonly string[]> = {
  brush: brushes,
  brushes: brushes,
  "paint brushes": brushes,
  roller: rollers,
  rollers: rollers,
  "roll buff": [...rollers, "Piece"],
  "brushes, rollers & tools": [
    "1 inch",
    "2 inch",
    "3 inch",
    "4 inch",
    "6 inch",
    "9 inch",
    "Piece",
  ],
  "paint spray": ["200 ml", "300 ml", "400 ml", "450 ml", "500 ml"],
  "spray paint": ["200 ml", "300 ml", "400 ml", "450 ml", "500 ml"],
  "wall putty": putty,
  "wall putty & fillers": putty,
  neel: ["10 g", "25 g", "50 g", "100 g", "250 g", "500 g", "1 kg"],
  chuna: ["1 kg", "5 kg", "10 kg", "20 kg", "25 kg", "50 kg"],
  gilo: powders,
  "red ox": powders,
  turpentine: solvents,
  tanker: ["1 L", "5 L", "10 L", "20 L", "Bucket"],
  primer: primer,
  "primers & sealers": primer,
  "red oxide primer": primer,
  "synthetic varnish": varnish,
  "wood stains & varnishes": varnish,
  "interior emulsion": distemper,
  "exterior paint": distemper,
  "enamel paint": [...paint, "250 ml", "500 ml", "1 L", "4 L"],
  waterproofing: ["1 kg", "5 kg", "20 kg", "1 L", "4 L", "16 L", "Bucket"],
  "tints & colorants": ["50 ml", "100 ml", "250 ml", "500 ml", "1 L", "Bucket"],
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
export function packDefaults(size: string, category?: string): {
  symbol: string;
  capacity: number | "";
  measured: boolean;
} {
  if (category?.trim().toLowerCase() === "regmal" && regmal.includes(size))
    return { symbol: "ft", capacity: parseInt(size, 10), measured: true };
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
