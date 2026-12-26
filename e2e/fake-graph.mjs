// A stand-in for Meta's Graph API in the E2E run (PLATFORM_WA_GRAPH_URL points here): it accepts
// the platform number's template messages and keeps the newest code sent to each number, read by
// tests/lib.ts through GET /codes/<number as sent, 20xxxxxxxxxx>.
import http from 'node:http';
import { appendFile } from 'node:fs';

const codes = new Map();
http
  .createServer((req, res) => {
    if (req.method === 'GET' && req.url.startsWith('/codes/')) {
      res.end(JSON.stringify({ code: codes.get(req.url.slice(7)) ?? '' }));
      return;
    }
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try {
        const m = JSON.parse(raw);
        // The real-life test reads who got what (loadtest -sent).
        if (process.env.SENT_FILE && m.to) appendFile(process.env.SENT_FILE, `${m.to} ${m.template?.name}\n`, () => {});
        const code = m.template?.components?.find((c) => c.type === 'body')?.parameters?.[0]?.text;
        if (m.template?.name?.endsWith('_code') && code) codes.set(m.to, code);
      } catch {
        // not a message: answered the same way
      }
      res.setHeader('Content-Type', 'application/json');
      res.end('{"messages":[{"id":"e2e"}]}');
    });
  })
  .listen(Number(process.env.PORT || 8095), '127.0.0.1');
