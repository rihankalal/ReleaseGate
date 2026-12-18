import { describe, it, expect, vi, afterEach } from 'vitest';
import { errorHandler, toErrorResponse } from '../src/middleware/errorHandler.js';
import { requireDb } from '../src/middleware/requireDb.js';
import { AppError } from '../src/errors.js';

function fakeRes() {
  const res = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

const fakeReq = { method: 'GET', path: '/api/projects' };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('toErrorResponse', () => {
  it('uses the status, message and field of an AppError', () => {
    expect(toErrorResponse(new AppError(409, 'Taken', 'name'))).toEqual({
      status: 409,
      message: 'Taken',
      field: 'name',
    });
  });

  it('maps a duplicate nameKey to 409 on field "name"', () => {
    const err = Object.assign(new Error('E11000'), { code: 11000, keyPattern: { nameKey: 1 } });
    expect(toErrorResponse(err)).toMatchObject({ status: 409, field: 'name' });
  });

  it.each(['MongooseServerSelectionError', 'MongoNetworkError', 'MongoNotConnectedError'])(
    'AC-52: maps %s to 503 "Database unavailable"',
    (name) => {
      const err = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:27018'), { name });
      expect(toErrorResponse(err)).toEqual({ status: 503, message: 'Database unavailable' });
    },
  );
});

describe('errorHandler', () => {
  it('sends 500 "Something went wrong" with no stack or internal message', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = fakeRes();
    const err = new Error('secret internal detail');

    errorHandler(err, fakeReq, res, () => {});

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: { message: 'Something went wrong' } });
    const sent = JSON.stringify(res.json.mock.calls[0][0]);
    expect(sent).not.toContain('secret internal detail');
    expect(sent).not.toContain('errorHandler.test');
  });

  it('includes field only when there is one', () => {
    const res = fakeRes();
    errorHandler(new AppError(400, 'Bad name', 'name'), fakeReq, res, () => {});
    expect(res.json).toHaveBeenCalledWith({ error: { message: 'Bad name', field: 'name' } });
  });
});

describe('requireDb', () => {
  it('AC-52: passes a 503 AppError on when the database is not connected', () => {
    const next = vi.fn();
    requireDb(() => false)(fakeReq, fakeRes(), next);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(503);
  });

  it('lets the request through when connected', () => {
    const next = vi.fn();
    requireDb(() => true)(fakeReq, fakeRes(), next);
    expect(next).toHaveBeenCalledWith();
  });
});
