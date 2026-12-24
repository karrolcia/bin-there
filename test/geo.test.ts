import assert from 'node:assert/strict';
import { test } from 'node:test';
import { covers, distanceMeters, formatDistance, nearest, searchRadius, type LngLat } from '../src/lib/geo';

const helsinki: LngLat = [24.9384, 60.1699];
/** Roughly this many metres north. */
const north = ([lng, lat]: LngLat, meters: number): LngLat => [lng, lat + meters / 111_195];

test('distance: Helsinki to Stockholm is about 396 km, and zero to itself', () => {
  assert.ok(Math.abs(distanceMeters(helsinki, [18.0686, 59.3293]) - 396_000) < 3_000);
  assert.equal(distanceMeters(helsinki, helsinki), 0);
});

test('distance works across the date line', () => {
  assert.ok(distanceMeters([179.999, 0], [-179.999, 0]) < 250);
});

test('search radius goes a bit past the view, within limits', () => {
  assert.equal(searchRadius(100), 1000);
  assert.equal(searchRadius(2000), 3000);
  assert.equal(searchRadius(50_000), 5000);
});

test('a small pan stays inside the searched area, a big one does not', () => {
  const searched = { center: helsinki, radius: 1000 };
  assert.equal(covers(searched, { center: north(helsinki, 400), radius: 500 }), true);
  assert.equal(covers(searched, { center: north(helsinki, 600), radius: 500 }), false);
  assert.equal(covers(null, { center: helsinki, radius: 1 }), false);
});

test('nearest picks the closest item, or null when there are none', () => {
  const far = { id: 1, coordinates: north(helsinki, 300) };
  const close = { id: 2, coordinates: north(helsinki, 50) };
  assert.equal(nearest(helsinki, [far, close])?.id, 2);
  assert.equal(nearest(helsinki, []), null);
});

test('distances read naturally', () => {
  assert.equal(formatDistance(84.6), '85m');
  assert.equal(formatDistance(1540), '1.5km');
});
