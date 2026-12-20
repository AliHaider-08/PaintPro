// Runs in the print window and the same-origin invoice preview. Keep this
// function self-contained so the hidden Electron window needs no Node access.
export async function fitPrintLayout(doc: Document, format: string) {
  const sheet = format === "A4" || format === "A5";
  const width = sheet ? (format === "A4" ? 210 : 148) : Number(format);
  const height = format === "A4" ? 297 : 210;
  const main = doc.querySelector("main")!;
  const body = doc.body;
  body.style.width = width + "mm";
  if (sheet) body.style.padding = "10mm 10mm 14mm";
  main.style.zoom = "1";
  main.classList.remove("compact");
  await doc.fonts.ready;
  await Promise.all(Array.from(doc.images, img => img.decode().catch(() => {})));
  if (sheet) {
    // Allow for rounding between CSS pixels, PDF points and printer dots.
    const available = (height - 26) * 96 / 25.4;
    const fits = () => main.getBoundingClientRect().height <= available &&
      main.scrollWidth <= main.clientWidth + 1;
    if (!fits()) main.classList.add("compact");
    for (const zoom of [0.96, 0.92, 0.88, 0.84, 0.8]) {
      if (fits()) break;
      main.style.zoom = String(zoom);
    }
    // Prefer readable continuation pages over shrinking an entire long report.
    if (!fits()) main.style.zoom = "1";
  }
  return Math.ceil(body.getBoundingClientRect().height);
}
