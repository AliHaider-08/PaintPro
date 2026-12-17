const paint = ["Gallon", "Quarter", "Pound"];
const distemper = ["Bucket", "Gallon", "Quarter"];

export function categorySizes(name?: string): readonly string[] {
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
