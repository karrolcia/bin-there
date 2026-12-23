import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { fetchWalkingRoute, NoRouteError } from '../src/lib/directions';

afterEach(() => mock.restoreAll());
const route = (body: unknown, status = 200) => {
  mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body), { status }));
  return fetchWalkingRoute([24.93, 60.16], [24.94, 60.17], 'pk.test', new AbortController().signal);
};

test('"you can\'t walk there" is told apart from a failed request', async () => {
  await assert.rejects(route({ code: 'NoRoute', routes: [] }), NoRouteError);
  await assert.rejects(route({}, 503), (error) => !(error instanceof NoRouteError));
});
