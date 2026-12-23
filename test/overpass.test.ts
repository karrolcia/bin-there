import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { fetchBins } from '../src/lib/overpass';

const area = { center: [24.9384, 60.1699] as [number, number], radius: 1000 };
const reply = (status: number, elements: unknown[] = []) =>
  new Response(JSON.stringify({ elements }), { status });
const answers = (...responses: (() => Response)[]) => {
  let call = 0;
  return mock.method(globalThis, 'fetch', async () => responses[Math.min(call++, responses.length - 1)]());
};
const signal = () => new AbortController().signal;

afterEach(() => mock.restoreAll());

test('turns OpenStreetMap nodes into bins', async () => {
  const fetch = answers(() => reply(200, [
    { id: 7, lat: 60.17, lon: 24.94, tags: { name: 'Esplanadi' } },
    { id: 8, lat: 60.18, lon: 24.95 },
  ]));
  assert.deepEqual(await fetchBins(area, signal()), [
    { id: 7, coordinates: [24.94, 60.17], name: 'Esplanadi' },
    { id: 8, coordinates: [24.95, 60.18], name: 'Public Bin' },
  ]);
  assert.match(String(fetch.mock.calls[0].arguments[1]?.body), /around:1000,60\.1699,24\.9384/);
});

test('retries when Overpass is busy, then succeeds', async () => {
  const fetch = answers(() => reply(429), () => reply(504), () => reply(200));
  assert.deepEqual(await fetchBins(area, signal(), 1), []);
  assert.equal(fetch.mock.callCount(), 3);
});

test('gives up after three tries', async () => {
  const fetch = answers(() => reply(504));
  await assert.rejects(fetchBins(area, signal(), 1), /504/);
  assert.equal(fetch.mock.callCount(), 3);
});

test('does not retry a request Overpass refuses', async () => {
  const fetch = answers(() => reply(400));
  await assert.rejects(fetchBins(area, signal(), 1), /400/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('a cancelled search stops instead of retrying', async () => {
  const fetch = answers(() => reply(429));
  const controller = new AbortController();
  const search = fetchBins(area, controller.signal, 10_000);
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(search);
  assert.equal(fetch.mock.callCount(), 1);
});

test('treats an Overpass timeout as a failure, not as "no bins"', async () => {
  const timedOut = () =>
    new Response(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out in "query"' }), { status: 200 });
  const fetch = answers(timedOut);
  await assert.rejects(fetchBins(area, signal(), 1), /timed out/);
  assert.equal(fetch.mock.callCount(), 3);
});
