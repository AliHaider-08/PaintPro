// Quantities and capacities are stored in thousandths. Reject a partial
// thousandth of an output pack instead of rounding inventory up or down.
export function convertedQuantity(input: number, from: number, to: number) {
  if (![input, from, to].every(n => Number.isSafeInteger(n) && n > 0)) return 0;
  const total = BigInt(input) * BigInt(from);
  if (total % BigInt(to) !== 0n) return 0;
  const output = total / BigInt(to);
  return output <= 2147483647n ? Number(output) : 0;
}

// Balti counts containers. It has no fixed conversion to litres.
export function compatiblePackUnits(a: {dimension:string; symbol:string}, b: {dimension:string; symbol:string}) {
  const container = (symbol:string) => /^(balti|bucket)$/i.test(symbol.trim());
  return a.dimension === b.dimension && container(a.symbol) === container(b.symbol);
}

const paint = ["Balti", "Gallon", "Quarter", "Pound"];
const distemper = ["Balti", "Gallon", "Quarter"];
const regmal = Array.from({length: 10}, (_, i) => `${i + 1} ft`);

// These categories have explicit store rules. Other categories use suggestions.
export function pricedByKg(name?: string | null) {
  return ["neel", "chuna"].includes(name?.trim().toLowerCase() ?? "");
}

// Fixed packs such as 500 g Sunyre also use kg for stock conversions.
export function soldByKg(category: string | undefined, size: string, unit: string) {
  return pricedByKg(category) && size === "1 kg" && unit === "kg";
}

const pieceSizes = new Map<string, readonly string[]>([
  ["roller", ["Piece"]],
  ["roll buff", ["Piece"]],
  ["stick roller", ["3 m", "4 m"]],
  ["waterproof regmal", ["Piece"]],
  ["turpentine", ["Small", "Medium", "Large"]],
]);

export function pricedByPiece(name?: string, size?: string, unit?: string) {
  if (unit === "pc") return true;
  const sizes = pieceSizes.get(name?.trim().toLowerCase() ?? "");
  return !!sizes && (size === undefined || sizes.includes(size));
}

export function fixedSizes(name?: string): readonly string[] {
  if (pricedByKg(name)) return ["1 kg"];
  const category = name?.trim().toLowerCase() ?? "";
  const pieces = pieceSizes.get(category);
  if (pieces) return pieces;
  switch (category) {
    case "paint spray":
    case "spray paint":
      return ["250 ml", "300 ml", "400 ml", "450 ml"];
    case "patta regmal":
      return ["1 ft"];
    case "regmal":
      return regmal;
    case "chonnatube":
      return ["Piece"];
    case "interior wall putty":
    case "exterior wall putty":
      return ["Quarter", "Gallon", "Balti"];
    case "interior primer":
    case "exterior primer":
      return ["Gallon", "Quarter", "Balti"];
    case "gilo":
      return ["1000 g", "500 g", "100 g"];
    case "sunyre":
      return ["100 g", "500 g", "1000 g"];
    case "red ox":
    case "red ox primer":
    case "red oxide primer":
      return ["Gallon", "Quarter"];
    case "metallic finish":
    case "lacquer":
    case "undercoat primer":
    case "paint remover":
    case "thinner":
    case "thinners":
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
      return ["Gallon", "Balti"];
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
const liquids = ["250 ml", "500 ml", "1 L", "4 L", "Balti"];
const putty = ["500 g", "1 kg", "5 kg", "10 kg", "20 kg", "25 kg", "40 kg"];
const varnish = ["Quarter", "Gallon", ...liquids];
const primer = ["Quarter", "Gallon", "Balti", "1 L", "4 L", "16 L"];
const suggestions: Record<string, readonly string[]> = {
  brush: brushes,
  brushes: brushes,
  "paint brushes": brushes,
  rollers: rollers,
  "brushes, rollers & tools": [
    "1 inch",
    "2 inch",
    "3 inch",
    "4 inch",
    "6 inch",
    "9 inch",
    "Piece",
  ],
  "wall putty": putty,
  "wall putty & fillers": putty,
  primer: primer,
  "primers & sealers": primer,
  "synthetic varnish": varnish,
  "wood stains & varnishes": varnish,
  "interior emulsion": distemper,
  "exterior paint": distemper,
  "enamel paint": [...paint, "250 ml", "500 ml", "1 L", "4 L"],
  waterproofing: ["1 kg", "5 kg", "20 kg", "1 L", "4 L", "16 L", "Balti"],
  "tints & colorants": ["50 ml", "100 ml", "250 ml", "500 ml", "1 L", "Balti"],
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

// Editable suggestions for new purchase rows only. Saved pack capacities take precedence.
export function purchaseCapacity(size: string, symbol: string) {
  const label = size.trim().toLowerCase();
  if (symbol === "L" && label === "gallon") return 4;
  if (symbol === "kg" && label === "pound") return 0.454;
  return 1;
}

// The dimension printed on a tool is not a pack capacity.
export function packDefaults(size: string, category?: string): {
  symbol: string;
  capacity: number | "";
  measured: boolean;
} {
  if (pricedByPiece(category, size))
    return { symbol: "pc", capacity: 1, measured: true };
  if (["regmal", "patta regmal"].includes(category?.trim().toLowerCase() ?? "") && regmal.includes(size))
    return { symbol: "ft", capacity: parseInt(size, 10), measured: true };
  const match = /^(\d+(?:\.\d+)?)\s*(ml|l|g|kg)(?:\s+(?:tin|can|bottle|pack|bag|balti|bucket|jar|drum|box|pouch|tub))?$/i.exec(size.trim());
  if (match) {
    const unit = match[2].toLowerCase();
    return {
      symbol: unit.endsWith("g") ? "kg" : "L",
      capacity: Number(match[1]) / (unit === "g" || unit === "ml" ? 1000 : 1),
      measured: true,
    };
  }
  if (/^balti$/i.test(size))
    return { symbol: "balti", capacity: "", measured: false };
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
