# CiteVerify Quickstart & Academic Lab Guide

> **Zero-Signup, Cryptographically Verifiable BibTeX/DOI/arXiv Citation & Retraction Inspector**  
> Backed by live Open-Science APIs: **Crossref**, **OpenAlex**, and **Europe PMC**.  
> Now featuring **1-line GitHub Actions CI Gate** & **SARIF 2.1.0 Code Scanning**!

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
   - 🔴 **RETRACTED**: Retraction notice or expression of concern detected (CV001).
   - ⚠️ **HALLUCINATED**: Identifier not found in public indexes (CV002).
   - 🟡 **METADATA MISMATCH**: Title or year differs from upstream index (CV003).
   - ⚪ **UNVERIFIABLE**: Upstream registries temporarily unreachable (CV004).
4. **Export Clean BibTeX & Verification Receipts**: Download clean BibTeX entries with cryptographic validation receipts.

---

## 3. CLI & Local Verification Quickstart

Run directly using Node 20+:

```bash
# Clone the repository
git clone https://github.com/TheMoonlightLabs/citeverify.git
cd citeverify

# Run test suite
npm test

# Verify a BibTeX file and output SARIF 2.1.0 for GitHub Code Scanning
node bin/citeverify.mjs ./references.bib --sarif --strict

# Output clean Markdown table report
node bin/citeverify.mjs ./references.bib --md
```

---

## 4. 1-Line GitHub Action CI Workflow

Protect your lab's preprint repositories and LaTeX/Overleaf manuscripts from citing retracted or fabricated literature. Add `.github/workflows/citeverify.yml`:

```yaml
name: Verify Citations
on: [push, pull_request]

jobs:
  citation-gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: CiteVerify Gate
        uses: TheMoonlightLabs/citeverify@master
        with:
          file: './references.bib'
          strict: 'true'
          sarif-output: 'citeverify.sarif.json'

      - name: Upload SARIF to GitHub Code Scanning
        uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: 'citeverify.sarif.json'
```

---

## 5. Sample Test Fixtures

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
*Expected Status*: `RETRACTED (CV001: Error)`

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
*Expected Status*: `HALLUCINATED (CV002: Error)`
