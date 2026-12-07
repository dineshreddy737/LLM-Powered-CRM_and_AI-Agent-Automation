import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import agent from './api/agent.js';
import session from './api/session.js';
import workspace from './api/workspace.js';

const endpoints = new Map([['/api/agent',agent],['/api/session',session],['/api/workspace',workspace]]);

try { loadEnvFile('.env'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const files = { '/': ['index.html', 'text/html'], '/styles.css': ['styles.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'], '/seed.js': ['seed.js', 'text/javascript'], '/handoff.js': ['handoff.js', 'text/javascript'], '/evaluation.json': ['evaluation.json', 'application/json'] };
createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const endpoint = endpoints.get(path);
    if (endpoint) {
      const parts = [];
      let size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > (path === '/api/workspace' ? 1000000 : path === '/api/session' ? 4096 : 140000)) {
          res.writeHead(413, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Request is too large.' }));
          return;
        }
        parts.push(part);
      }
      req.body = Buffer.concat(parts).toString() || undefined;
      res.status = status => { res.statusCode = status; return res; };
      res.json = data => res.setHeader('Content-Type', 'application/json').end(JSON.stringify(data));
      await endpoint(req, res);
      return;
    }
    const file = files[path];
    if (!file) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8` });
    res.end(await readFile(fileURLToPath(new URL(`./public/${file[0]}`, import.meta.url))));
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end('Server error');
  }
}).listen(Number(process.env.PORT || 3000), () => console.log('Relay CRM listening on port', process.env.PORT || 3000));
