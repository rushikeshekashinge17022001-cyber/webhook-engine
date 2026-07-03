import http from 'node:http';

export interface TestHttpServer {
  url: string;
  requestCount: (path: string) => number;
  close: () => Promise<void>;
}

type Handler = (
  path: string,
  requestNumber: number,
  body: string,
) => { status: number; body?: unknown };

/**
 * A real local HTTP server the notify/crmUpdate executors call over the
 * network — not a mock of axios. Bound to an ephemeral port so parallel
 * test files never collide. `requestNumber` (1-indexed, per path) lets a
 * test simulate "fails twice then recovers" deterministically.
 */
export function startTestHttpServer(handler: Handler): Promise<TestHttpServer> {
  return new Promise((resolve) => {
    const counts = new Map<string, number>();

    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        const path = req.url ?? '/';
        const count = (counts.get(path) ?? 0) + 1;
        counts.set(path, count);
        const result = handler(path, count, body);
        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body ?? {}));
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        requestCount: (path) => counts.get(path) ?? 0,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}
