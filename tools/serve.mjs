#!/usr/bin/env node
/**
 * Petro Space Program — zero-dependency static file server.
 * Serves the project root so the app (and its service worker / install prompt) works over http.
 *
 * Usage: node tools/serve.mjs            (port 4173)
 *        PORT=8080 node tools/serve.mjs
 */
import { createServer } from 'node:http';
import { createReadStream, promises as fsp } from 'node:fs';
import { dirname, resolve, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const started = Date.now();
  res.on('finish', () => {
    console.log(`${new Date().toISOString().slice(11, 19)} ${res.statusCode} ${req.method} ${req.url} (${Date.now() - started}ms)`);
  });

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Bad Request');
  }
  if (pathname.includes('\0')) return send(res, 400, 'Bad Request');

  let file = resolve(join(ROOT, pathname));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return send(res, 403, 'Forbidden');

  try {
    let st = await fsp.stat(file);
    if (st.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, { Location: pathname + '/' });
        return res.end();
      }
      file = join(file, 'index.html');
      st = await fsp.stat(file);
    }
    if (!st.isFile()) return send(res, 404, 'Not Found');

    const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': type,
      'Content-Length': st.size,
      'Last-Modified': st.mtime.toUTCString(),
      ETag: etag,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    };
    if (file.endsWith(sep + 'sw.js')) headers['Service-Worker-Allowed'] = '/';

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
      return res.end();
    }

    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return send(res, 404, 'Not Found');
    console.error(err);
    return send(res, 500, 'Internal Server Error');
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    const next = PORT + 1;
    console.error(`✖ Port ${PORT} is already in use. Pick another port, e.g.\n` +
      `    PowerShell:  $env:PORT=${next}; npm start\n` +
      `    cmd.exe:     set PORT=${next} && npm start\n` +
      `    macOS/Linux: PORT=${next} npm start`);
  } else {
    console.error('✖ Server error:', err.message);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const shown = HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST;
  console.log('🚀 Petro Space Program — Tech Tree');
  console.log(`   Serving ${ROOT}`);
  console.log(`   Open http://${shown}:${PORT}/`);
  console.log('   Press Ctrl+C to stop.');
});

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
});
