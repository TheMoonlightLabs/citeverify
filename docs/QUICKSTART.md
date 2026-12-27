# CiteVerify Quickstart & Academic Lab Guide

> **Zero-Signup, Verifiable BibTeX/DOI/arXiv Citation & Retraction Inspector**  
> Backed by live Open-Science APIs: **Crossref**, **OpenAlex**, and **Europe PMC**.

---

## 1. The Crisis: Hallucinated Refs & Lingering Retractions
Modern research workflows and AI-assisted drafting engines create severe literature contamination:
- **Hallucinated Citations**: LLMs fabricate plausible-sounding papers with valid authors and realistic titles that do not exist in Crossref or OpenAlex.
- **Lingering Retractions**: Retracted biomedical and clinical papers continue being cited for an average of **5.8 years** post-retraction, propagating flawed findings.
- **Metadata Drift**: Incorrect DOIs, shifted page numbers, and mismatched publication years corrupt academic indexing.

`CiteVerify` solves this with zero credentials, zero bank OAuth, and zero opaque wrappers.

---

## 2. Interactive Browser Explorer
Visit the live client-side explorer on GitHub Pages:  
👉 **[https://themoonlightlabs.github.io/citeverify/](https://themoonlightlabs.github.io/citeverify/)**

1. **Paste BibTeX or DOI**: Drop raw BibTeX snippets, DOIs (`10.1038/...`), PMIDs, or arXiv IDs.
2. **Instant Multi-Registry Verification**: Queries Crossref, OpenAlex, and Europe PMC in parallel.
3. **Retraction & Status Badges**:
   - 🟢 **VERIFIED**: Found across registries with matching title and authors.
   - 🔴 **RETRACTED**: Retraction notice or expression of concern detected.
   - ⚠️ **UNVERIFIED / HALLUCINATED**: Identifier not found in public indexes.
4. **Export Clean BibTeX & Verification Receipts**: Download clean BibTeX entries with cryptographic SHA-256 validation receipts.

---

## 3. CLI & Local Verification Quickstart

Run directly using Node 20+:

```bash
# Clone the repository
git clone https://github.com/TheMoonlightLabs/citeverify.git
cd citeverify

# Run test suite
node --test test/citeverify.test.mjs

# Verify a single DOI
node src/cli.mjs verify "10.1038/s41586-020-2649-2"

# Inspect a BibTeX file for retracted or hallucinated citations
node src/cli.mjs scan ./manuscript.bib --format=sarif --output=citations.sarif.json
```

---

## 4. Sample Test Fixtures

Test your parser with standard validation fixtures:

### A. Valid Reference (AlphaFold Protein Structure)
```bibtex
@article{Jumper2021,
  doi = {10.1038/s41586-021-03819-2},
  author = {Jumper, John and Evans, Richard and Pritzel, Alexander and others},
  title = {Highly accurate protein structure prediction with AlphaFold},
  journal = {Nature},
  year = {2021}
}
```
*Expected Status*: `VERIFIED`

### B. Retracted Paper Example
```bibtex
@article{Mehra2020Retracted,
  doi = {10.1016/S0140-6736(20)31180-6},
  author = {Mehra, Mandeep R. and Desai, Sapan S. and Ruschitzka, Frank and Patel, Amit N.},
  title = {RETRACTED: Hydroxychloroquine or chloroquine with or without a macrolide for treatment of COVID-19},
  journal = {The Lancet},
  year = {2020}
}
```
*Expected Status*: `RETRACTED (Notice Issued: 2020-06-05)`

### C. Hallucinated LLM Fabrication
```bibtex
@article{Hallucinated2024,
  doi = {10.1038/s41586-024-99999-9},
  author = {Smith, Alex and Doe, John},
  title = {Quantum Neural Supercomputing for Room Temperature Superconductivity},
  journal = {Nature},
  year = {2024}
}
```
*Expected Status*: `UNVERIFIED / HALLUCINATION ALERT`

---

## 5. Lab CI/CD Integration

Integrate `CiteVerify` into your LaTeX or Overleaf GitHub repository to prevent submitting hallucinated or retracted citations in preprint drafts:

```yaml
name: Verify Citations
on: [push, pull_request]

jobs:
  citation-audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx citeverify scan ./references.bib --strict
```
