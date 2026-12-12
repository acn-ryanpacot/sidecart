// Web preview helper: forwards :8082 → :8081 (expo start --web) and adds cross-origin isolation headers
// so expo-sqlite's web worker (SharedArrayBuffer) works in the browser preview.
const http = require('http');

http
  .createServer((req, res) => {
    const upstream = http.request(
      { host: 'localhost', port: 8081, path: req.url, method: req.method, headers: req.headers },
      (up) => {
        const headers = {
          ...up.headers,
          'cross-origin-embedder-policy': 'credentialless',
          'cross-origin-opener-policy': 'same-origin',
        };
        res.writeHead(up.statusCode || 502, headers);
        up.pipe(res);
      },
    );
    upstream.on('error', () => {
      res.writeHead(502);
      res.end('upstream not ready');
    });
    req.pipe(upstream);
  })
  .listen(8082, () => console.log('isolation proxy on http://localhost:8082'));
