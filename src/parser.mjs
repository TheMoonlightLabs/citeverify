/**
 * CiteVerify Parser — zero-dependency BibTeX & plain-text reference parser
 * Extracts DOIs, PMIDs, arXiv IDs, titles, authors, and years.
 */

export function normalizeDoi(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;)\]]+$/, '')
    .trim();
  const match = cleaned.match(/10\.\d{4,9}\/[^\s"'<>]+/i);
  return match ? match[0].replace(/[.,;)\]]+$/, '') : null;
}

export function normalizeArxiv(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/(?:arxiv:\s*)?(\d{4}\.\d{4,5}(?:v\d+)?)/i);
  return match ? match[1] : null;
}

export function normalizePmid(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/(?:pmid:\s*)(\d{6,9})/i);
  return match ? match[1] : null;
}

export function stripLatex(str) {
  if (!str) return '';
  return str
    .replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeTitle(title) {
  return new Set(
    stripLatex(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

export function titleSimilarity(a, b) {
  const ta = tokenizeTitle(a);
  const tb = tokenizeTitle(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const w of ta) {
    if (tb.has(w)) inter++;
  }
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

function readBalanced(text, startIdx) {
  const open = text[startIdx];
  if (open === '{') {
    let depth = 0;
    let i = startIdx;
    for (; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') {
        depth--;
        if (depth === 0) return { value: text.slice(startIdx + 1, i), next: i + 1 };
      }
    }
    return { value: text.slice(startIdx + 1), next: text.length };
  }
  if (open === '"') {
    let i = startIdx + 1;
    for (; i < text.length; i++) {
      if (text[i] === '"' && text[i - 1] !== '\\') {
        return { value: text.slice(startIdx + 1, i), next: i + 1 };
      }
    }
    return { value: text.slice(startIdx + 1), next: text.length };
  }
  let i = startIdx;
  while (i < text.length && !/[,}\n\r]/.test(text[i])) i++;
  return { value: text.slice(startIdx, i).trim(), next: i };
}

export function parseBibtex(text) {
  const entries = [];
  const headerRe = /@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/g;
  let match;
  while ((match = headerRe.exec(text)) !== null) {
    const entryType = match[1].toLowerCase();
    if (['comment', 'preamble', 'string'].includes(entryType)) continue;
    const key = match[2].trim();
    let i = headerRe.lastIndex;
    const fields = {};
    while (i < text.length) {
      while (i < text.length && /[\s,]/.test(text[i])) i++;
      if (i >= text.length || text[i] === '}') break;
      const nameStart = i;
      while (i < text.length && /[a-zA-Z0-9_-]/.test(text[i])) i++;
      const fieldName = text.slice(nameStart, i).toLowerCase();
      while (i < text.length && /\s/.test(text[i])) i++;
      if (text[i] !== '=') {
        while (i < text.length && text[i] !== ',' && text[i] !== '}') i++;
        continue;
      }
      i++; // skip '='
      while (i < text.length && /\s/.test(text[i])) i++;
      const { value, next } = readBalanced(text, i);
      if (fieldName) fields[fieldName] = stripLatex(value);
      i = next;
    }
    const yearMatch = (fields.year || '').match(/\d{4}/);
    entries.push({
      id: key,
      entryType,
      title: fields.title || null,
      author: fields.author || null,
      year: yearMatch ? Number(yearMatch[0]) : null,
      journal: fields.journal || fields.booktitle || null,
      doi: normalizeDoi(fields.doi || fields.url || ''),
      pmid: normalizePmid(fields.pmid ? `pmid:${fields.pmid}` : ''),
      arxiv: normalizeArxiv(fields.eprint || fields.arxiv || fields.url || ''),
      raw: fields.title || fields.doi || key
    });
  }
  return entries;
}

export function parseReferenceLines(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  return lines.map((line, idx) => {
    const doi = normalizeDoi(line);
    const pmid = normalizePmid(line);
    const arxiv = normalizeArxiv(line);
    const yearMatch = line.match(/\b(19|20)\d{2}\b/);
    let title = null;
    if (!doi && !pmid && !arxiv) {
      title = line.replace(/^\[\d+\]\s*/, '').trim();
    } else if (line.length > 40) {
      const cleaned = line
        .replace(/https?:\/\/\S+/g, '')
        .replace(/doi:\s*\S+/gi, '')
        .replace(/pmid:\s*\d+/gi, '')
        .replace(/arxiv:\s*\S+/gi, '')
        .trim();
      if (cleaned.length > 15) title = cleaned;
    }
    return {
      id: `ref-${idx + 1}`,
      entryType: 'reference',
      title,
      author: null,
      year: yearMatch ? Number(yearMatch[0]) : null,
      journal: null,
      doi,
      pmid,
      arxiv,
      raw: line
    };
  });
}

export function parseInput(text) {
  if (!text || typeof text !== 'string') return [];
  if (/@[a-zA-Z]+\s*\{/.test(text)) {
    const bib = parseBibtex(text);
    if (bib.length > 0) return bib;
  }
  return parseReferenceLines(text);
}
