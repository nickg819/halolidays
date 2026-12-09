// @vitest-environment node
// v2 item 8: the local mock binds to 127.0.0.1 only.
import { describe, it, expect } from 'vitest';
import { start } from '../../supabase/mock/server.mjs';

describe('mock server', () => {
  it('listens on 127.0.0.1 only', async () => {
    const server = await start(0);
    try {
      const addr = server.address();
      expect(addr && typeof addr === 'object' ? addr.address : addr).toBe('127.0.0.1');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
