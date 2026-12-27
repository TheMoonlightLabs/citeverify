/**
 * CiteVerify Verification Engine
 * Combines Crossref, OpenAlex, and Europe PMC signals to flag:
 * RETRACTED | HALLUCINATED | METADATA_MISMATCH | PREPRINT_ONLY | VERIFIED
 */

import { titleSimilarity } from './parser.mjs';
import { fetchCrossref, fetchOpenAlex, fetchEuropePMC } from './clients.mjs';

export async function verifyCitation(entry, options = {}) {
  const { fetchImpl = fetch, timeoutMs = 10000 } = options;
  const { doi, pmid, arxiv, title, year } = entry;

  const [cr, oa, epmc] = await Promise.all([
    fetchCrossref({ doi, title: doi ? null : title, fetchImpl, timeoutMs }),
    fetchOpenAlex({ doi, title: doi ? null : title, fetchImpl, timeoutMs }),
    fetchEuropePMC({ doi, pmid, title: doi || pmid ? null : title, fetchImpl, timeoutMs })
  ]);

  const foundSources = [cr, oa, epmc].filter((r) => r.found);
  const evidenceUrls = foundSources.map((r) => r.url).filter(Boolean);

  if (foundSources.length === 0) {
    const allNetworkFailed = [cr, oa, epmc].every((r) => r.status === 0 || Boolean(r.error));
    if (allNetworkFailed) {
      return {
        id: entry.id,
        verdict: 'UNVERIFIABLE',
        severity: 'warning',
        reason: 'All upstream registries (Crossref, OpenAlex, Europe PMC) were unreachable (network error/timeout).',
        input: { doi, pmid, arxiv, title, year },
        resolved: null,
        titleSimilarity: 0,
        sourcesChecked: ['crossref', 'openalex', 'europepmc'],
        sourcesMatched: [],
        evidenceUrls: []
      };
    }
    return {
      id: entry.id,
      verdict: 'HALLUCINATED',
      severity: 'critical',
      reason: doi
        ? `DOI ${doi} did not resolve in Crossref, OpenAlex, or Europe PMC.`
        : 'Citation could not be matched in Crossref, OpenAlex, or Europe PMC.',
      input: { doi, pmid, arxiv, title, year },
      resolved: null,
      titleSimilarity: 0,
      sourcesChecked: ['crossref', 'openalex', 'europepmc'],
      sourcesMatched: [],
      evidenceUrls: []
    };
  }

  const canonical = oa.found ? oa : cr.found ? cr : epmc;
  const resolvedTitle = canonical.title || cr.title || oa.title || epmc.title || null;
  const resolvedYear = canonical.year || cr.year || oa.year || epmc.year || null;
  const resolvedDoi = canonical.doi || cr.doi || oa.doi || epmc.doi || null;

  const sim = title && resolvedTitle ? Number(titleSimilarity(title, resolvedTitle).toFixed(3)) : 1;
  const isRetracted = Boolean(cr.isRetracted || oa.isRetracted || epmc.isRetracted);
  const isPreprint = Boolean(
    (arxiv && !resolvedDoi) ||
      (foundSources.every((s) => s.isPreprint) && foundSources.length > 0)
  );

  // If no DOI was provided and fuzzy title search returned a low-similarity hit, treat as HALLUCINATED
  if (!doi && !pmid && title && sim < 0.45) {
    return {
      id: entry.id,
      verdict: 'HALLUCINATED',
      severity: 'critical',
      reason: `No matching paper found (closest registry title similarity ${(sim * 100).toFixed(0)}%).`,
      input: { doi, pmid, arxiv, title, year },
      resolved: { title: resolvedTitle, year: resolvedYear, doi: resolvedDoi },
      titleSimilarity: sim,
      sourcesChecked: ['crossref', 'openalex', 'europepmc'],
      sourcesMatched: foundSources.map((s) => s.source),
      evidenceUrls
    };
  }

  let verdict = 'VERIFIED';
  let severity = 'ok';
  let reason = `Confirmed in ${foundSources.map((s) => s.source).join(', ')}.`;

  if (isRetracted) {
    verdict = 'RETRACTED';
    severity = 'critical';
    const flaggers = [cr, oa, epmc].filter((s) => s.isRetracted).map((s) => s.source);
    reason = `Official retraction flagged by ${flaggers.join(', ')}.`;
  } else if (title && resolvedTitle && sim < 0.5) {
    verdict = 'METADATA_MISMATCH';
    severity = 'warning';
    reason = `DOI resolved, but claimed title differs significantly from registry (${(sim * 100).toFixed(0)}% overlap).`;
  } else if (year && resolvedYear && Math.abs(year - resolvedYear) > 1) {
    verdict = 'METADATA_MISMATCH';
    severity = 'warning';
    reason = `Claimed year (${year}) differs from registry publication year (${resolvedYear}).`;
  } else if (isPreprint) {
    verdict = 'PREPRINT_ONLY';
    severity = 'info';
    reason = 'Found only as an unrefereed preprint; no peer-reviewed journal version linked.';
  }

  return {
    id: entry.id,
    verdict,
    severity,
    reason,
    input: { doi, pmid, arxiv, title, year },
    resolved: {
      title: resolvedTitle,
      year: resolvedYear,
      doi: resolvedDoi,
      venue: canonical.venue || cr.venue || epmc.venue || null,
      citedByCount: oa.citedByCount ?? epmc.citedByCount ?? null,
      oaUrl: oa.oaUrl || null
    },
    titleSimilarity: sim,
    sourcesChecked: ['crossref', 'openalex', 'europepmc'],
    sourcesMatched: foundSources.map((s) => s.source),
    evidenceUrls
  };
}

export async function verifyBatch(entries, options = {}) {
  const concurrency = Math.max(1, Math.min(options.concurrency || 3, 8));
  const results = new Array(entries.length);
  let cursor = 0;

  async function worker() {
    while (cursor < entries.length) {
      const idx = cursor++;
      results[idx] = await verifyCitation(entries[idx], options);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, () => worker()));

  const counts = {
    total: results.length,
    verified: 0,
    retracted: 0,
    hallucinated: 0,
    mismatch: 0,
    preprint: 0,
    unverifiable: 0
  };

  for (const r of results) {
    if (r.verdict === 'VERIFIED') counts.verified++;
    else if (r.verdict === 'RETRACTED') counts.retracted++;
    else if (r.verdict === 'HALLUCINATED') counts.hallucinated++;
    else if (r.verdict === 'METADATA_MISMATCH') counts.mismatch++;
    else if (r.verdict === 'PREPRINT_ONLY') counts.preprint++;
    else if (r.verdict === 'UNVERIFIABLE') counts.unverifiable++;
  }

  const critical = counts.retracted + counts.hallucinated;
  const penalty = critical * 25 + counts.mismatch * 10;
  const integrityScore = counts.total === 0 ? 100 : Math.max(0, Math.round(100 - penalty / counts.total * 4));

  return {
    generatedAt: new Date().toISOString(),
    summary: { ...counts, integrityScore },
    results
  };
}

export function formatMarkdown(report) {
  const s = report.summary;
  const lines = [
    `# CiteVerify Report`,
    ``,
    `- **Total Citations:** ${s.total}`,
    `- **Verified:** ${s.verified} | **Retracted:** ${s.retracted} | **Hallucinated:** ${s.hallucinated} | **Mismatch:** ${s.mismatch} | **Preprint:** ${s.preprint}`,
    `- **Integrity Score:** ${s.integrityScore}/100`,
    ``,
    `| ID | Verdict | Reason | Evidence |`,
    `|---|---|---|---|`
  ];
  for (const r of report.results) {
    const ev = r.evidenceUrls[0] ? `[link](${r.evidenceUrls[0]})` : '—';
    lines.push(`| \`${r.id}\` | **${r.verdict}** | ${r.reason.replace(/\|/g, '\\|')} | ${ev} |`);
  }
  return lines.join('\n');
}

export function formatCsv(report) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['id', 'verdict', 'severity', 'doi', 'resolved_title', 'resolved_year', 'reason', 'evidence_url'].join(',');
  const rows = report.results.map((r) =>
    [
      r.id,
      r.verdict,
      r.severity,
      r.resolved?.doi || r.input?.doi || '',
      r.resolved?.title || '',
      r.resolved?.year || '',
      r.reason,
      r.evidenceUrls[0] || ''
    ]
      .map(esc)
      .join(',')
  );
  return [header, ...rows].join('\n');
}

export function formatSarif(report, artifactUri = 'references.bib') {
  const ruleMap = {
    RETRACTED: { id: 'CV001', level: 'error', name: 'RetractedCitation' },
    HALLUCINATED: { id: 'CV002', level: 'error', name: 'HallucinatedCitation' },
    METADATA_MISMATCH: { id: 'CV003', level: 'warning', name: 'MetadataMismatch' },
    UNVERIFIABLE: { id: 'CV004', level: 'warning', name: 'UnverifiableCitation' }
  };

  const sarifResults = report.results
    .filter((r) => ruleMap[r.verdict])
    .map((r) => {
      const rule = ruleMap[r.verdict];
      return {
        ruleId: rule.id,
        level: rule.level,
        message: { text: `[${r.id}] ${r.verdict}: ${r.reason}` },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: artifactUri }
            }
          }
        ]
      };
    });

  return JSON.stringify(
    {
      $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'CiteVerify',
              version: '0.2.0',
              informationUri: 'https://github.com/TheMoonlightLabs/citeverify',
              rules: [
                { id: 'CV001', name: 'RetractedCitation', shortDescription: { text: 'Citation refers to an officially retracted publication.' } },
                { id: 'CV002', name: 'HallucinatedCitation', shortDescription: { text: 'Citation DOI/ID/title could not be found in Crossref, OpenAlex, or Europe PMC.' } },
                { id: 'CV003', name: 'MetadataMismatch', shortDescription: { text: 'Claimed title or year differs significantly from upstream registry metadata.' } },
                { id: 'CV004', name: 'UnverifiableCitation', shortDescription: { text: 'Upstream science registries were unreachable during verification.' } }
              ]
            }
          },
          results: sarifResults
        }
      ]
    },
    null,
    2
  );
}
