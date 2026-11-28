// Local forwarding proxy so Chrome can reach workspace subdomains of Dev :3002.
// Chrome on this Windows host cannot connect to *.localhost:3002 (ERR_EMPTY_RESPONSE)
// even though the listener answers; the proxy preserves the original Host header.
const http = require('node:http');

const TARGET_PORT = 3002;

const server = http.createServer((request, response) => {
  let target;
  try {
    target = new URL(request.url);
  } catch {
    response.statusCode = 400;
    response.end('bad request');
    return;
  }
  const forwarded = http.request(
    {
      host: '127.0.0.1',
      port: TARGET_PORT,
      method: request.method,
      path: `${target.pathname}${target.search}`,
      headers: { ...request.headers, host: target.host },
    },
    (upstream) => {
      response.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(response);
    },
  );
  forwarded.on('error', (error) => {
    response.statusCode = 502;
    response.end(String(error.message));
  });
  request.pipe(forwarded);
});

server.listen(Number(process.env.UAT_PROXY_PORT ?? 8899), '127.0.0.1', () => {
  process.stdout.write('proxy:' + server.address().port);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
