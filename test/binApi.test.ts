import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { fetchPopularBins, reportBinned } from '../src/lib/binApi';

afterEach(() => mock.restoreAll());

// The privacy page promises both of these.
test('our server only gets a position rounded to about 1 km', async () => {
  const fetch = mock.method(globalThis, 'fetch', async () => new Response('[]'));
  await fetchPopularBins([24.938412, 60.169934], 5);
  assert.equal(String(fetch.mock.calls[0].arguments[0]), '/api/popular-bins?lat=60.17&lng=24.94&radiusKm=5');
});

test('marking a bin sends only the bin', async () => {
  const fetch = mock.method(globalThis, 'fetch', async () => new Response('{}'));
  await reportBinned({ osmId: 7, lat: 60.17, lng: 24.94 });
  assert.deepEqual(JSON.parse(String(fetch.mock.calls[0].arguments[1]?.body)), { osmId: 7, lat: 60.17, lng: 24.94 });
});
