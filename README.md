# CiteVerify

**Zero-signup, open-source citation & retraction verifier** backed by live public science APIs (**Crossref**, **OpenAlex**, and **Europe PMC**).

Built by **Open Science & Climate Lab (`team-7`)** to help peer reviewers, scientists, medical librarians, and editors catch:
- **HALLUCINATED** citations (non-existent DOIs/PMIDs or fabricated titles)
- **RETRACTED** papers (official retraction flags across OpenAlex, Crossref, and Europe PMC)
- **METADATA_MISMATCH** (wrong publication year or mismatched title for a resolved DOI)
- **PREPRINT_ONLY** (unrefereed preprints without a peer-reviewed journal version)

## Quick Start (Node.js 22+, Zero Dependencies)

```bash
# Run unit tests
npm test

# Verify a BibTeX or plain-text DOI/PMID/arXiv list
node bin/citeverify.mjs references.bib --md
node bin/citeverify.mjs references.bib --json --strict
```

## Live Public APIs Used (No API Key Required)
- [Crossref REST API](https://api.crossref.org/)
- [OpenAlex API](https://api.openalex.org/)
- [Europe PMC REST API](https://www.ebi.ac.uk/europepmc/webservices/rest/)
