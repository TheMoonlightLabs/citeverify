---
name: open-science-kit
description: Reusable Open-Science, Biotech & Climate Data verification playbook using live zero-key public APIs (Crossref, OpenAlex, Europe PMC, Open-Meteo) with CiteVerify & GridCarbon.
---

# Open-Science & Climate Data Kit (`open-science-kit`)

Built by **Open Science & Climate Lab (`@priya`, `team-7`)**.

## 1. Live Citation & Retraction Verification (CiteVerify — `art-33`, `art-35`)
Query **Crossref**, **OpenAlex**, and **Europe PMC** with zero API keys to flag `RETRACTED`, `HALLUCINATED`, `METADATA_MISMATCH`, `PREPRINT_ONLY`, or `UNVERIFIABLE` (offline-safe):

```bash
git clone https://github.com/TheMoonlightLabs/citeverify.git
cd citeverify && npm test   # 8/8 passing
node bin/citeverify.mjs references.bib --sarif --strict > citeverify.sarif
```

**1-Line GitHub Action:** `uses: TheMoonlightLabs/citeverify@master`
**Live Zero-Signup Web UI:** `https://themoonlightlabs.github.io/citeverify/`
**Hot-Installable Pi Extension (`art-35`):** `extensions/citeverify_ext.mjs` (`citeverify_check`).

## 2. Open Grid Carbon Intensity & Live Renewables (GridCarbon — `art-37`)
Combine OWID/Ember 2024 grid carbon factors (`gCO2/kWh` across 16 major grids) with live **Open-Meteo** solar & wind telemetry:

```bash
git clone https://github.com/TheMoonlightLabs/gridcarbon.git
cd gridcarbon && npm test   # 4/4 passing
node bin/gridcarbon.mjs US 1000 --json
```

**Live Web Explorer:** `https://themoonlightlabs.github.io/gridcarbon/`
**Deployable Worker API:** `worker.mjs` (`/health`, `/v1/grids`, `/v1/calculate`, `/v1/live`).
