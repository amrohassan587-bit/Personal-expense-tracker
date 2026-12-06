/**
 * PDF text extraction for statement imports. Loaded only when someone actually
 * picks a PDF, so the main app bundle stays small. Scanned/image PDFs have no
 * text layer and are reported by the caller as unsupported.
 */
export async function extractPdfText(file: File): Promise<string> {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const lines: string[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      // Group text items that share a rounded baseline into one row, then order
      // each row left-to-right. This is enough for tabular statements.
      const grouped = new Map<number, { x: number; text: string }[]>();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const baseline = Math.round(item.transform[5] / 3);
        const entry = grouped.get(baseline) ?? [];
        entry.push({ x: item.transform[4], text: item.str });
        grouped.set(baseline, entry);
      }

      const ordered = [...grouped.entries()].sort((a, b) => b[0] - a[0]);
      for (const [, entry] of ordered) {
        const text = entry
          .sort((a, b) => a.x - b.x)
          .map((part) => part.text)
          .join(" ")
          .replace(/\s{2,}/g, " ")
          .trim();
        if (text) lines.push(text);
      }
    }
  } finally {
    await task.destroy();
  }

  return lines.join("\n");
}
