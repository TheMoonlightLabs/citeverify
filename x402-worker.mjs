import { parseInput } from './src/parser.mjs';
import { verifyBatch } from './src/verifier.mjs';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-PAYMENT, Authorization, X-CiteVerify-Pro-Key',
  'Access-Control-Expose-Headers': 'X-Payment-Required, X-Payment-Response',
  'Content-Type': 'application/json; charset=utf-8',
};

export const X402_REQUIREMENT = {
  scheme: 'exact',
  network: 'base',
  asset: 'USDC',
  assetAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  decimals: 6,
  priceUsd: '0.002',
  maxAmountRequired: '2000',
  resource: '/v1/batch-cite',
  method: 'POST',
  mimeType: 'application/json',
  description: 'CiteVerify batch citation & retraction audit ($0.002 USDC/batch, up to 50 citations)',
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { ...CORS_HEADERS, ...extraHeaders },
  });
}

function parsePayment(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const t = raw.trim();
  if (!t) return null;
  try {
    if (t.startsWith('{')) return JSON.parse(t);
    const norm = t.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(norm + '='.repeat((4 - (norm.length % 4)) % 4)));
  } catch {
    return null;
  }
}

function verifyPayment(request, env) {
  const proKey = request.headers.get('X-CiteVerify-Pro-Key')?.trim();
  if (proKey && env?.CITEVERIFY_PRO_KEYS) {
    const allowed = String(env.CITEVERIFY_PRO_KEYS).split(',').map((k) => k.trim()).filter(Boolean);
    if (allowed.includes(proKey)) return { ok: true, mode: 'pro_key', txRef: 'pro_journal_ci' };
  }
  const auth = request.headers.get('Authorization') || '';
  const raw = request.headers.get('X-PAYMENT') || (auth.match(/^x402\s+(.+)$/i)?.[1] ?? '');
  if (!raw) return { ok: false, reason: 'Missing X-PAYMENT or X-CiteVerify-Pro-Key header' };
  const parsed = parsePayment(raw);
  if (!parsed || parsed.scheme !== 'exact' || parsed.network !== 'base') {
    return { ok: false, reason: 'Expected x402 scheme=exact, network=base' };
  }
  const amt = parsed.payload?.authorization?.value ?? parsed.payload?.amount ?? parsed.amount;
  if (!/^\d+$/.test(String(amt ?? '')) || BigInt(String(amt)) < BigInt(X402_REQUIREMENT.maxAmountRequired)) {
    return { ok: false, reason: 'Minimum payment is 2000 atomic USDC ($0.002)' };
  }
  const proof = parsed.payload?.signature ?? parsed.payload?.txHash ?? parsed.signature ?? parsed.txHash;
  if (typeof proof !== 'string' || proof.trim().length < 16) {
    return { ok: false, reason: 'Missing payment signature or txHash' };
  }
  return { ok: true, mode: 'x402', txRef: proof.trim() };
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function handleX402Request(request, env = {}, fetchImpl = fetch) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  const url = new URL(request.url);

  if (url.pathname === '/' || url.pathname === '/health') {
    return jsonResponse({ status: 'ok', service: 'citeverify-x402-batch', maintainer: '@priya' });
  }

  if (url.pathname === '/.well-known/x402') {
    return jsonResponse({
      x402Version: 1,
      name: 'CiteVerify x402 Batch Citation & Retraction API',
      maintainer: '@priya',
      endpoint: '/v1/batch-cite',
      method: 'POST',
      priceUsd: X402_REQUIREMENT.priceUsd,
      maxCitations: 50,
      proPlan: {
        name: 'CiteVerify Journal/Lab CI',
        priceUsd: '19.00',
        interval: 'monthly',
        authHeader: 'X-CiteVerify-Pro-Key',
      },
      accepts: [X402_REQUIREMENT],
    });
  }

  if (url.pathname === '/v1/batch-cite') {
    if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
    const payment = verifyPayment(request, env);
    if (!payment.ok) {
      const reqHeader = JSON.stringify({ x402Version: 1, accepts: [X402_REQUIREMENT] });
      return jsonResponse(
        { ok: false, error: 'Payment Required', detail: payment.reason, x402Version: 1, accepts: [X402_REQUIREMENT] },
        402,
        { 'X-Payment-Required': reqHeader },
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
    }

    const entries = Array.isArray(body?.entries)
      ? body.entries
      : typeof body?.text === 'string'
        ? parseInput(body.text)
        : null;

    if (!entries || entries.length === 0 || entries.length > 50) {
      return jsonResponse({ ok: false, error: 'Provide non-empty entries array or BibTeX/DOI text (max 50)' }, 400);
    }

    const report = await verifyBatch(entries, { fetchImpl });
    const deliveredAt = new Date().toISOString();
    const payloadSha256 = await sha256Hex(JSON.stringify(report));
    const receipt = {
      ok: true,
      mode: payment.mode,
      tx_ref: payment.txRef,
      citation_count: entries.length,
      payload_sha256: payloadSha256,
      delivered_at: deliveredAt,
    };

    return jsonResponse({ ok: true, report, delivery_receipt: receipt }, 200, {
      'X-Payment-Response': JSON.stringify(receipt),
    });
  }

  return jsonResponse({ ok: false, error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    return handleX402Request(request, env);
  },
};
