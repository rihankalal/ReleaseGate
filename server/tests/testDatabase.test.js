import { describe, it, expect, inject } from 'vitest';
import mongoose from 'mongoose';

// D31: each run uses its own releasegate_<12 hex>_test database, never the shared one.
describe('test database (D31)', () => {
  it('is this run’s own database, still ending in _test', () => {
    const name = mongoose.connection.db.databaseName;
    expect(name).toMatch(/^releasegate_[0-9a-f]{12}_test$/);
    expect(name).not.toBe('releasegate_test');
    expect(new URL(inject('testDbUri')).pathname).toBe(`/${name}`);
  });
});
