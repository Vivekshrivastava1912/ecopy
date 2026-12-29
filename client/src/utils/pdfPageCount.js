/**
 * Lightweight client-side PDF page counter.
 * Avoids bundling heavy pdfjs-dist workers while giving accurate page counts
 * for standard PDFs before uploading to storage.
 */
export const estimatePdfPageCount = async (file) => {
  try {
    if (!file) return 1;
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder('latin1').decode(buffer);

    // Count individual /Type /Page dictionary objects (excluding /Pages)
    const pageMatches = text.match(/\/Type\s*\/Page\b(?!s)/g);
    if (pageMatches && pageMatches.length > 0) {
      return pageMatches.length;
    }

    // Fallback: inspect highest /Count value inside /Pages tree
    const countMatches = [...text.matchAll(/\/Type\s*\/Pages\b[\s\S]{0,200}?\/Count\s+(\d+)/g)];
    if (countMatches.length > 0) {
      const counts = countMatches.map((m) => parseInt(m[1], 10)).filter((n) => !isNaN(n) && n > 0);
      if (counts.length > 0) {
        return Math.max(...counts);
      }
    }

    return 1;
  } catch (err) {
    console.warn('PDF page count fallback to 1:', err);
    return 1;
  }
};
