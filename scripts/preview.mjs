import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import site from '../dist/server/index.js';

const origin = 'http://127.0.0.1:4173';
createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, origin);
    const result = await site.fetch(new Request(origin + url.pathname + url.search, {method:incoming.method}), {});
    outgoing.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) Readable.fromWeb(result.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    outgoing.writeHead(500).end('Preview failed.');
  }
}).listen(4173, '127.0.0.1', () => process.stdout.write('Preview at ' + origin + '\n'));
