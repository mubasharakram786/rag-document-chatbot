/**
 * Split text into overlapping chunks of roughly `chunkSize` characters,
 * preferring to break at paragraph / sentence / word boundaries.
 */
function chunkText(text, chunkSize = 1000, overlap = 200) {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  if (overlap >= chunkSize) overlap = Math.floor(chunkSize / 5);

  const chunks = [];
  let start = 0;

  while (start < clean.length) {
    let end = Math.min(start + chunkSize, clean.length);

    if (end < clean.length) {
      const window = clean.slice(start, end);
      const minBreak = Math.floor(chunkSize * 0.5);
      const breakAt = [
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("\n"),
        window.lastIndexOf(" "),
      ].find((i) => i > minBreak);
      if (breakAt !== undefined) end = start + breakAt + 1;
    }

    const chunk = clean.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}

module.exports = chunkText;
