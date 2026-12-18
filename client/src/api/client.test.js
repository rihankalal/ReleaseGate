import { describe, it, expect, afterEach, vi } from 'vitest';
import { api, request } from './client.js';

const respond = (status, text) => vi.stubGlobal('fetch', vi.fn(async () => new Response(text, { status })));

afterEach(() => vi.unstubAllGlobals());

describe('request', () => {
  it('returns the body of a successful response', async () => {
    respond(200, '[{"id":"1"}]');
    expect(await request('GET', '/api/projects')).toEqual([{ id: '1' }]);
  });

  it("passes on the server's message, status and field", async () => {
    respond(409, '{"error":{"message":"A project with this name already exists","field":"name"}}');
    await expect(request('POST', '/api/projects', { name: 'x' })).rejects.toMatchObject({
      name: 'ApiError',
      message: 'A project with this name already exists',
      status: 409,
      field: 'name',
    });
  });

  it.each([[502, ''], [500, '<html></html>'], [200, '']])(
    'gives a clear message for %i with a body that is not JSON',
    async (status, text) => {
      respond(status, text);
      await expect(request('GET', '/api/projects')).rejects.toThrow(/Could not reach the server/);
    },
  );

  it('gives a clear message when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('GET', '/api/projects')).rejects.toThrow(/Could not reach the server/);
  });
});

it('escapes an environment name in the address', async () => {
  respond(200, '{}');
  await api.saveEnvironment('p1', 'My Prod', [{ name: 'A', isBlank: false }]);
  expect(fetch).toHaveBeenCalledWith(
    '/api/projects/p1/environments/My%20Prod',
    expect.objectContaining({ method: 'PUT', body: '{"keys":[{"name":"A","isBlank":false}]}' }),
  );
});
