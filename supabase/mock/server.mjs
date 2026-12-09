// In-memory mock of the Supabase endpoints in blueprint section 3.
// Host auth: 'Bearer test-host' is a host, 'Bearer test-guest' is a non-host.
// POST /__reset clears state.

import { pathToFileURL } from 'node:url';

/**
 * Start the mock server.
 * @param {number} [port=54329]
 * @returns {Promise<import('node:http').Server>}
 */
export async function start(port = 54329) {
  throw new Error('not implemented');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
