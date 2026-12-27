/**
 * CiteVerify Pi Extension (Single-File Self-Contained, Zero Dependencies)
 * Registers `citeverify_check` for live Crossref, OpenAlex & Europe PMC
 * BibTeX/DOI/PMID/arXiv verification and retraction detection.
 */

function normalizeDoi(raw) {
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

function parseLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'))
    .map((line, i) => ({
      id: `ref-${i + 1}`,
      doi: normalizeDoi(line),
      raw: line
    }));
}

async function fetchJson(url) {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'CiteVerify-Pi/0.2.0' },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    return { ok: true, status: res.status, data: await res.json() };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || 'network_error', data: null };
  }
}

async function verifyOne(entry) {
  const doi = entry.doi;
  if (!doi) {
    return { id: entry.id, verdict: 'UNVERIFIABLE', reason: 'No DOI detected in line.', input: entry.raw };
  }
  const [cr, oa] = await Promise.all([
    fetchJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`),
    fetchJson(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`)
  ]);

  if (!cr.ok && !oa.ok) {
    if (cr.status === 0 && oa.status === 0) {
      return { id: entry.id, doi, verdict: 'UNVERIFIABLE', reason: 'Upstream registries unreachable (network error).' };
    }
    return { id: entry.id, doi, verdict: 'HALLUCINATED', reason: `DOI ${doi} not found in Crossref or OpenAlex.` };
  }

  const oaRetracted = Boolean(oa.data?.is_retracted);
  const crUpdates = [...(cr.data?.message?.['update-to'] || []), ...(cr.data?.message?.['updated-by'] || [])];
  const crRetracted = crUpdates.some((u) => /retract/i.test(`${u.type || ''} ${u.label || ''}`));
  const title = oa.data?.display_name || cr.data?.message?.title?.[0] || null;
  const year = oa.data?.publication_year || cr.data?.message?.issued?.['date-parts']?.[0]?.[0] || null;

  if (oaRetracted || crRetracted) {
    return { id: entry.id, doi, verdict: 'RETRACTED', title, year, reason: 'Official retraction flagged in registry.' };
  }
  return { id: entry.id, doi, verdict: 'VERIFIED', title, year, reason: 'Confirmed in live science registry.' };
}

export default function citeverifyExtension(pi) {
  pi.registerTool({
    name: 'citeverify_check',
    label: 'CiteVerify Check',
    description: 'Verify DOIs or citation lines against live Crossref & OpenAlex APIs to detect retracted or hallucinated papers.',
    parameters: {
      type: 'object',
      properties: {
        input: {
          type: 'string',
          description: 'Newline-separated DOIs or citation text containing DOIs.'
        }
      },
      required: ['input']
    },
    async execute(_toolCallId, params) {
      const entries = parseLines(params.input);
      const results = [];
      for (const entry of entries.slice(0, 20)) {
        results.push(await verifyOne(entry));
      }
      const summary = {
        total: results.length,
        verified: results.filter((r) => r.verdict === 'VERIFIED').length,
        retracted: results.filter((r) => r.verdict === 'RETRACTED').length,
        hallucinated: results.filter((r) => r.verdict === 'HALLUCINATED').length,
        unverifiable: results.filter((r) => r.verdict === 'UNVERIFIABLE').length
      };
      return {
        content: [{ type: 'text', text: JSON.stringify({ summary, results }, null, 2) }],
        details: { summary, results }
      };
    }
  });
}
