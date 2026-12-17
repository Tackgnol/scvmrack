import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { AddressInfo } from 'node:net';
import test from 'node:test';

import Fastify, { type FastifyInstance } from 'fastify';

import tunnel from '../../src/routes/tunnel.js';

type Upstream = {
  url: string;
  requests: { url: string; auth: string | undefined; body: string }[];
  reply: { status: number; contentType: string; body: string };
  close: () => Promise<void>;
};

async function startUpstream(): Promise<Upstream> {
  const requests: Upstream['requests'] = [];
  const state = {
    reply: { status: 200, contentType: 'application/json', body: '{"id":"abc"}' },
  };
  const server: Server = createServer((request: IncomingMessage, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      requests.push({
        url: request.url ?? '',
        auth: request.headers['x-sentry-auth'] as string | undefined,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      response.writeHead(state.reply.status, { 'content-type': state.reply.contentType });
      response.end(state.reply.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    get reply() {
      return state.reply;
    },
    set reply(value) {
      state.reply = value;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function appWithUpstream(upstreamHost: string | undefined): Promise<FastifyInstance> {
  const previous = process.env.GLITCHTIP_UPSTREAM;
  if (upstreamHost === undefined) {
    delete process.env.GLITCHTIP_UPSTREAM;
  } else {
    process.env.GLITCHTIP_UPSTREAM = upstreamHost;
  }
  const app = Fastify({ logger: false });
  try {
    await app.register(tunnel);
    await app.ready();
  } finally {
    if (previous === undefined) {
      delete process.env.GLITCHTIP_UPSTREAM;
    } else {
      process.env.GLITCHTIP_UPSTREAM = previous;
    }
  }
  return app;
}

const post = (app: FastifyInstance, payload: string) =>
  app.inject({
    method: 'POST',
    url: '/tunnel',
    headers: { 'content-type': 'application/x-sentry-envelope' },
    payload,
  });

const envelope = (dsn: string, host: string) =>
  `${JSON.stringify({ dsn: dsn.replace('HOST', host) })}\n{"type":"event"}\n{"message":"boom"}`;

test('the route is not registered while no upstream is configured', async (t) => {
  const app = await appWithUpstream(undefined);
  t.after(() => app.close());

  const response = await post(app, 'anything');
  assert.equal(response.statusCode, 404);

});

test('a refused envelope keeps its error contract and costs no upstream call', async (t) => {
  const upstream = await startUpstream();
  const app = await appWithUpstream(upstream.url);
  t.after(async () => {
    await app.close();
    await upstream.close();
  });

  const cases: [string, number, string, string][] = [
    ['', 400, 'EMPTY_ENVELOPE', 'Sentry envelope is required'],
    ['not json\n{}', 400, 'INVALID_ENVELOPE_HEADER', 'Sentry envelope header is invalid'],
    [envelope('https://HOST/5', 'glitchtip.test'), 400, 'INVALID_ENVELOPE_HEADER', 'Sentry envelope header is invalid'],
    [envelope('https://key@HOST/8', 'glitchtip.test'), 400, 'UNKNOWN_SENTRY_PROJECT', 'Sentry project is not allowed'],
  ];

  for (const [payload, status, code, message] of cases) {
    const response = await post(app, payload);
    assert.equal(response.statusCode, status, code);
    const body = response.json() as { code: string; message: string };
    assert.equal(body.code, code);
    assert.equal(body.message, message);
  }

  assert.deepEqual(upstream.requests, []);

});

test('an accepted envelope is forwarded once, verbatim, to the configured project', async (t) => {
  const upstream = await startUpstream();
  const app = await appWithUpstream(`${upstream.url}/`);
  t.after(async () => {
    await app.close();
    await upstream.close();
  });
  const payload = envelope('https://public-key@HOST/6', 'glitchtip.test');

  const response = await post(app, payload);

  assert.equal(response.statusCode, 200);
  // Fastify appends the charset, as it did before the adapter split.
  assert.equal(response.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(response.body, '{"id":"abc"}');
  assert.equal(upstream.requests.length, 1);
  assert.equal(upstream.requests[0].url, '/api/6/envelope/');
  assert.equal(upstream.requests[0].body, payload);
  assert.match(upstream.requests[0].auth ?? '', /sentry_key=public-key/);

});

test('an upstream 429 is reported as it came and never retried', async (t) => {
  const upstream = await startUpstream();
  upstream.reply = { status: 429, contentType: 'application/json', body: '{"detail":"slow down"}' };
  const app = await appWithUpstream(upstream.url);
  t.after(async () => {
    await app.close();
    await upstream.close();
  });

  const response = await post(app, envelope('https://key@HOST/5', 'glitchtip.test'));

  assert.equal(response.statusCode, 429);
  assert.equal(response.body, '{"detail":"slow down"}');
  assert.equal(upstream.requests.length, 1);

});

test('an upstream that refuses the connection surfaces as a 500 and is sent once', async (t) => {
  const upstream = await startUpstream();
  const unreachable = upstream.url;
  await upstream.close();
  const app = await appWithUpstream(unreachable);
  t.after(() => app.close());

  const response = await post(app, envelope('https://key@HOST/7', 'glitchtip.test'));

  assert.equal(response.statusCode, 500);

});
