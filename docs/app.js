const SAMPLE_INPUT = `10.1038/s41586-020-2649-2
10.1126/science.abb4557
10.1016/S0140-6736(97)11096-0`;

const inputEl = document.getElementById("input-text");
const statusEl = document.getElementById("status-bar");
const resultsEl = document.getElementById("results");
const summaryEl = document.getElementById("summary-grid");
const btnSample = document.getElementById("btn-sample");
const btnVerify = document.getElementById("btn-verify");
const btnExport = document.getElementById("btn-export");

let lastResults = [];

function extractDois(text) {
  const regex = /10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g;
  const matches = text.match(regex) || [];
  return [...new Set(matches.map((d) => d.replace(/[.,;}\]]+$/, "")))];
}

async function verifyDoi(doi) {
  const encoded = encodeURIComponent(doi);
  const [crRes, oaRes] = await Promise.allSettled([
    fetch(`https://api.crossref.org/works/${encoded}`).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://api.openalex.org/works/https://doi.org/${encoded}`).then((r) => (r.ok ? r.json() : null)),
  ]);

  const cr = crRes.status === "fulfilled" && crRes.value ? crRes.value.message : null;
  const oa = oaRes.status === "fulfilled" && oaRes.value ? oaRes.value : null;

  if (!cr && !oa) {
    return { doi, status: "missing", title: "DOI not found in Crossref or OpenAlex", venue: "-", year: "-", citations: 0, retracted: false };
  }

  const title = (cr && cr.title && cr.title[0]) || (oa && oa.title) || "Untitled work";
  const venue = (cr && cr["container-title"] && cr["container-title"][0]) || (oa && oa.primary_location?.source?.display_name) || "Unknown venue";
  const year = (cr && cr.published?.["date-parts"]?.[0]?.[0]) || (oa && oa.publication_year) || "-";
  const citations = (oa && oa.cited_by_count) ?? (cr && cr["is-referenced-by-count"]) ?? 0;
  const retracted = Boolean(
    (oa && oa.is_retracted) ||
    (cr && Array.isArray(cr["update-to"]) && cr["update-to"].some((u) => /retract/i.test(u.type || "")))
  );

  return {
    doi,
    status: retracted ? "flagged" : "ok",
    title,
    venue,
    year,
    citations,
    retracted,
  };
}

function renderResults(items) {
  lastResults = items;
  summaryEl.hidden = false;
  document.getElementById("stat-total").textContent = items.length;
  document.getElementById("stat-ok").textContent = items.filter((i) => i.status === "ok").length;
  document.getElementById("stat-flagged").textContent = items.filter((i) => i.status === "flagged").length;
  document.getElementById("stat-missing").textContent = items.filter((i) => i.status === "missing").length;
  btnExport.disabled = items.length === 0;

  resultsEl.innerHTML = items
    .map((item) => {
      const pillClass = item.status === "ok" ? "ok" : item.status === "flagged" ? "warn" : "err";
      const pillText = item.status === "ok" ? "Verified" : item.status === "flagged" ? "Retracted" : "Not Found";
      return `
        <article class="result-card">
          <div class="result-top">
            <div>
              <h3 class="result-title">${item.title}</h3>
              <div class="result-meta">
                DOI: <code>${item.doi}</code> · ${item.venue} (${item.year}) · Citations: <strong>${item.citations}</strong>
              </div>
            </div>
            <span class="pill ${pillClass}">${pillText}</span>
          </div>
        </article>`;
    })
    .join("");
}

btnSample.addEventListener("click", () => {
  inputEl.value = SAMPLE_INPUT;
});

btnVerify.addEventListener("click", async () => {
  const dois = extractDois(inputEl.value);
  if (dois.length === 0) {
    statusEl.textContent = "No valid DOIs found. Paste at least one DOI (e.g. 10.1038/s41586-020-2649-2).";
    return;
  }
  btnVerify.disabled = true;
  statusEl.textContent = `Verifying ${dois.length} DOI(s) against live Crossref & OpenAlex APIs...`;
  const results = await Promise.all(dois.map(verifyDoi));
  renderResults(results);
  statusEl.textContent = `Done. Verified ${dois.length} DOI(s).`;
  btnVerify.disabled = false;
});

btnExport.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(lastResults, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "citeverify-report.json";
  a.click();
});
