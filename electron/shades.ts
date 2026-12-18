export const normal = (value?: string | null) =>
  (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

type Shade = { colour?: string; shadeCode?: string; swatch?: string };
export function sameShade(a: Shade, b: Shade) {
  if (a.shadeCode && b.shadeCode)
    return normal(a.shadeCode) === normal(b.shadeCode);
  return (
    normal(a.colour) === normal(b.colour) &&
    (!!a.colour || (!a.shadeCode && !b.shadeCode))
  );
}
export function productName(p: Shade & { name?: string }) {
  return [p.name, p.colour, p.shadeCode].filter(Boolean).join(" · ");
}
