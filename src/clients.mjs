/**
 * CiteVerify Live Science API Clients (Crossref, OpenAlex, Europe PMC)
 * Zero dependencies — uses Node 22 native fetch + AbortSignal.timeout.
 */

const USER_AGENT = 'CiteVerify/0.1.0 (https://github.com/TheMoonlightLabs/citeverify; mailto:open-science@themoonlightlabs.org)';

async function safeJsonFetch(url, fetchImpl = fetch, timeoutMs = 10000) {
  try {
    const res = await fetchImpl(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT
      },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || 'network_error', data: null };
  }
}

export async function fetchCrossref({ doi, title, fetchImpl = fetch, timeoutMs = 10000 }) {
  let url = null;
  if (doi) {
    url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
  } else if (title) {
    url = `https://api.crossref.org/works?query.title=${encodeURIComponent(title)}&rows=1`;
  } else {
    return { source: 'crossref', found: false };
  }

  const res = await safeJsonFetch(url, fetchImpl, timeoutMs);
  if (!res.ok || !res.data?.message) {
    return { source: 'crossref', found: false, status: res.status, error: res.error || null };
  }

  const item = doi ? res.data.message : res.data.message.items?.[0];
  if (!item) return { source: 'crossref', found: false };

  const updates = Array.isArray(item['update-to']) ? item['update-to'] : [];
  const updatedBy = Array.isArray(item['updated-by']) ? item['updated-by'] : [];
  const allUpdates = [...updates, ...updatedBy];
  const isRetracted =
    allUpdates.some((u) => /retract/i.test(`${u.type || ''} ${u.label || ''}`)) ||
    /retracted/i.test(item.title?.[0] || '');

  const issuedParts = item.issued?.['date-parts']?.[0] || item.published?.['date-parts']?.[0] || [];
  const year = typeof issuedParts[0] === 'number' ? issuedParts[0] : null;
  const authors = Array.isArray(item.author)
    ? item.author.map((a) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean)
    : [];

  return {
    source: 'crossref',
    found: true,
    doi: item.DOI || doi || null,
    title: Array.isArray(item.title) ? item.title[0] : item.title || null,
    year,
    authors,
    venue: item['container-title']?.[0] || null,
    type: item.type || null,
    isRetracted,
    isPreprint: item.type === 'posted-content',
    url: item.DOI ? `https://doi.org/${item.DOI}` : null
  };
}

export async function fetchOpenAlex({ doi, title, fetchImpl = fetch, timeoutMs = 10000 }) {
  let url = null;
  if (doi) {
    url = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`;
  } else if (title) {
    url = `https://api.openalex.org/works?search=${encodeURIComponent(title)}&per-page=1`;
  } else {
    return { source: 'openalex', found: false };
  }

  const res = await safeJsonFetch(url, fetchImpl, timeoutMs);
  if (!res.ok || !res.data) {
    return { source: 'openalex', found: false, status: res.status, error: res.error || null };
  }

  const item = doi ? res.data : res.data.results?.[0];
  if (!item || !item.id) return { source: 'openalex', found: false };

  const authors = Array.isArray(item.authorships)
    ? item.authorships.map((a) => a.author?.display_name).filter(Boolean)
    : [];

  return {
    source: 'openalex',
    found: true,
    id: item.id,
    doi: item.doi ? item.doi.replace(/^https?:\/\/doi\.org\//i, '') : doi || null,
    title: item.display_name || item.title || null,
    year: item.publication_year || null,
    authors,
    venue: item.primary_location?.source?.display_name || null,
    type: item.type || null,
    isRetracted: Boolean(item.is_retracted),
    isPreprint: item.type === 'preprint',
    citedByCount: typeof item.cited_by_count === 'number' ? item.cited_by_count : null,
    oaUrl: item.open_access?.oa_url || null,
    url: item.id
  };
}

export async function fetchEuropePMC({ doi, pmid, title, fetchImpl = fetch, timeoutMs = 10000 }) {
  let query = null;
  if (pmid) {
    query = `EXT_ID:${pmid} AND SRC:MED`;
  } else if (doi) {
    query = `DOI:"${doi}"`;
  } else if (title) {
    query = `TITLE:"${title.replace(/"/g, '')}"`;
  } else {
    return { source: 'europepmc', found: false };
  }

  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&pageSize=1&resultType=core`;
  const res = await safeJsonFetch(url, fetchImpl, timeoutMs);
  if (!res.ok || !res.data?.resultList?.result?.length) {
    return { source: 'europepmc', found: false, status: res.status, error: res.error || null };
  }

  const item = res.data.resultList.result[0];
  const pubTypes = item.pubTypeList?.pubType || [];
  const isRetracted = pubTypes.some((t) => /retracted/i.test(t));
  const isPreprint =
    item.source === 'PPR' || pubTypes.some((t) => /preprint/i.test(t));

  return {
    source: 'europepmc',
    found: true,
    doi: item.doi || doi || null,
    pmid: item.pmid || pmid || null,
    pmcid: item.pmcid || null,
    title: item.title || null,
    year: item.pubYear ? Number(item.pubYear) : null,
    venue: item.journalTitle || item.bookOrReportDetails?.publisher || null,
    isRetracted,
    isPreprint,
    isOpenAccess: item.isOpenAccess === 'Y',
    citedByCount: typeof item.citedByCount === 'number' ? item.citedByCount : null,
    url: item.pmid
      ? `https://europepmc.org/article/MED/${item.pmid}`
      : item.doi
        ? `https://doi.org/${item.doi}`
        : null
  };
}
