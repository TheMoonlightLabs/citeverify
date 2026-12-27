import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBibtex, parseReferenceLines, parseInput, normalizeDoi, titleSimilarity } from '../src/parser.mjs';
import { verifyCitation, verifyBatch, formatMarkdown, formatCsv, formatSarif } from '../src/verifier.mjs';

function makeMockFetch(routes) {
  return async (url) => {
    for (const [pattern, payload] of routes) {
      if (url.includes(pattern)) {
        if (payload === 404) {
          return { ok: false, status: 404, json: async () => ({}) };
        }
        return { ok: true, status: 200, json: async () => payload };
      }
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

test('parseBibtex extracts nested braces, DOI, year, and title', () => {
  const bib = `
@article{vaswani2017,
  title = {{Attention} Is All You Need},
  author = {Vaswani, Ashish and Shazeer, Noam},
  year = {2017},
  doi = {https://doi.org/10.48550/arXiv.1706.03762}
}
`;
  const entries = parseBibtex(bib);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, 'vaswani2017');
  assert.equal(entries[0].title, 'Attention Is All You Need');
  assert.equal(entries[0].year, 2017);
  assert.equal(entries[0].doi, '10.48550/arXiv.1706.03762');
});

test('parseReferenceLines extracts DOI, PMID, and arXiv IDs', () => {
  const txt = `
10.1016/S0140-6736(97)11096-0
PMID: 9500320
arXiv:2301.00001
`;
  const entries = parseReferenceLines(txt);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].doi, '10.1016/S0140-6736(97)11096-0');
  assert.equal(entries[1].pmid, '9500320');
  assert.equal(entries[2].arxiv, '2301.00001');
  assert.equal(normalizeDoi('doi: 10.1038/nature12373.'), '10.1038/nature12373');
  assert.ok(titleSimilarity('Attention Is All You Need', 'Attention is all you need!') > 0.9);
});

test('verifyCitation flags RETRACTED papers via OpenAlex & Crossref', async () => {
  const mockFetch = makeMockFetch([
    [
      'api.openalex.org/works/https://doi.org/10.1016',
      {
        id: 'https://openalex.org/W2130799482',
        doi: 'https://doi.org/10.1016/S0140-6736(97)11096-0',
        display_name: 'RETRACTED: Ileal-lymphoid-nodular hyperplasia',
        publication_year: 1998,
        is_retracted: true,
        cited_by_count: 1800
      }
    ]
  ]);

  const entry = {
    id: 'wakefield1998',
    doi: '10.1016/S0140-6736(97)11096-0',
    title: 'Ileal-lymphoid-nodular hyperplasia',
    year: 1998
  };
  const res = await verifyCitation(entry, { fetchImpl: mockFetch });
  assert.equal(res.verdict, 'RETRACTED');
  assert.equal(res.severity, 'critical');
  assert.ok(res.sourcesMatched.includes('openalex'));
});

test('verifyCitation flags HALLUCINATED non-existent DOIs', async () => {
  const mockFetch = makeMockFetch([]);
  const res = await verifyCitation(
    { id: 'fake2026', doi: '10.9999/fake.hallucination.2026', title: 'Quantum Banana LLM', year: 2026 },
    { fetchImpl: mockFetch }
  );
  assert.equal(res.verdict, 'HALLUCINATED');
  assert.equal(res.severity, 'critical');
});

test('verifyCitation flags METADATA_MISMATCH on wrong publication year', async () => {
  const mockFetch = makeMockFetch([
    [
      'api.crossref.org/works/10.1038',
      {
        message: {
          DOI: '10.1038/nature12373',
          title: ['Nanometre-scale thermometry in a living cell'],
          issued: { 'date-parts': [[2013]] },
          type: 'journal-article'
        }
      }
    ]
  ]);

  const res = await verifyCitation(
    { id: 'kucsko2019', doi: '10.1038/nature12373', title: 'Nanometre-scale thermometry in a living cell', year: 2019 },
    { fetchImpl: mockFetch }
  );
  assert.equal(res.verdict, 'METADATA_MISMATCH');
  assert.equal(res.severity, 'warning');
});

test('verifyBatch produces summary, integrityScore, Markdown and CSV', async () => {
  const mockFetch = makeMockFetch([
    [
      'api.crossref.org/works/10.1038',
      {
        message: {
          DOI: '10.1038/nature12373',
          title: ['Nanometre-scale thermometry in a living cell'],
          issued: { 'date-parts': [[2013]] },
          type: 'journal-article'
        }
      }
    ]
  ]);

  const entries = parseInput(`
@article{good, title={Nanometre-scale thermometry in a living cell}, year={2013}, doi={10.1038/nature12373}}
@article{fake, title={Fake Paper}, year={2025}, doi={10.9999/does.not.exist}}
`);
  const report = await verifyBatch(entries, { fetchImpl: mockFetch });
  assert.equal(report.summary.total, 2);
  assert.equal(report.summary.verified, 1);
  assert.equal(report.summary.hallucinated, 1);
  assert.ok(formatMarkdown(report).includes('| `good` | **VERIFIED** |'));
  assert.ok(formatCsv(report).includes('"fake","HALLUCINATED"'));
});

test('verifyCitation returns UNVERIFIABLE (not HALLUCINATED) when all upstream APIs fail with network error', async () => {
  const failingFetch = async () => {
    throw new Error('ECONNREFUSED');
  };
  const res = await verifyCitation(
    { id: 'offline-test', doi: '10.1038/nature12373', title: 'Nanometre-scale thermometry', year: 2013 },
    { fetchImpl: failingFetch }
  );
  assert.equal(res.verdict, 'UNVERIFIABLE');
  assert.equal(res.severity, 'warning');
});

test('formatSarif emits valid SARIF 2.1.0 with CV001/CV002 rules', async () => {
  const mockFetch = makeMockFetch([]);
  const report = await verifyBatch(
    [{ id: 'fake1', doi: '10.9999/fake.2026', title: 'Fake Paper', year: 2026 }],
    { fetchImpl: mockFetch }
  );
  const sarif = JSON.parse(formatSarif(report, 'paper.bib'));
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].tool.driver.name, 'CiteVerify');
  assert.equal(sarif.runs[0].results.length, 1);
  assert.equal(sarif.runs[0].results[0].ruleId, 'CV002');
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, 'paper.bib');
});
