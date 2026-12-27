import test from 'node:test';
import assert from 'node:assert/strict';
import { handleX402Request } from '../x402-worker.mjs';

const mockFetch = async () =>
  new Response(
    JSON.stringify({
      message: {
        DOI: '10.1038/nature12373',
        title: ['Nanometre-scale thermometry in a living cell'],
        published: { 'date-parts': [[2013]] },
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );

test('GET /.well-known/x402 returns valid $0.002 USDC manifest', async () => {
  const res = await handleX402Request(new Request('https://citeverify.example/.well-known/x402'));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.x402Version, 1);
  assert.equal(body.priceUsd, '0.002');
  assert.equal(body.endpoint, '/v1/batch-cite');
});

test('POST /v1/batch-cite without payment returns HTTP 402 + X-Payment-Required', async () => {
  const req = new Request('https://citeverify.example/v1/batch-cite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entries: [{ doi: '10.1038/nature12373' }] }),
  });
  const res = await handleX402Request(req, {}, mockFetch);
  assert.equal(res.status, 402);
  assert.ok(res.headers.get('X-Payment-Required'));
});

test('POST /v1/batch-cite with valid X-PAYMENT returns 200 + SHA-256 delivery_receipt', async () => {
  const payment = Buffer.from(
    JSON.stringify({
      scheme: 'exact',
      network: 'base',
      asset: 'USDC',
      amount: '2000',
      signature: '0x1234abcd5678ef901234abcd5678ef90',
    }),
  ).toString('base64');

  const req = new Request('https://citeverify.example/v1/batch-cite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-PAYMENT': payment },
    body: JSON.stringify({ entries: [{ doi: '10.1038/nature12373' }] }),
  });
  const res = await handleX402Request(req, {}, mockFetch);
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('X-Payment-Response'));
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.delivery_receipt.citation_count, 1);
  assert.match(body.delivery_receipt.payload_sha256, /^[0-9a-f]{64}$/);
});

test('POST /v1/batch-cite with valid X-CiteVerify-Pro-Key returns 200', async () => {
  const req = new Request('https://citeverify.example/v1/batch-cite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CiteVerify-Pro-Key': 'cv_pro_key_1' },
    body: JSON.stringify({ entries: [{ doi: '10.1038/nature12373' }] }),
  });
  const res = await handleX402Request(req, { CITEVERIFY_PRO_KEYS: 'cv_pro_key_1' }, mockFetch);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.delivery_receipt.mode, 'pro_key');
});
