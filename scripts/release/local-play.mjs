// Guest-only Windows playtesting. Never serve the checkout as a directory.
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = new URL('../../', import.meta.url);
const host = '127.0.0.1';
const port = 4184;
const origin = 'http://' + host + ':' + port;
const types = new Map(Object.entries({
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.webmanifest':'application/manifest+json',
  '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml'
}));
const tracked = execFileSync('git', ['ls-files', '-z'], {cwd:fileURLToPath(root), encoding:'utf8'});
const assets = new Set(tracked.split('\0').filter(file => types.has(extname(file)) &&
  (!file.includes('/') || /^(assets|games|build-webgl)\//.test(file) ||
    file === 'supabase/functions/verify-mtb/simulator.js')));

const server = createServer(async (req, res) => {
  if (req.headers.host !== host + ':' + port || !['GET','HEAD'].includes(req.method)) {
    return res.writeHead(403).end();
  }
  try {
    const url = new URL(req.url, origin);
    const file = decodeURIComponent(url.pathname.slice(1)) || 'index.html';
    if (url.origin !== origin || !assets.has(file)) return res.writeHead(404).end();
    const body = file === 'online-config.js'
      ? 'window.ARCADE_ONLINE_CONFIG = {url:"", key:""};'
      : await readFile(new URL(file, root));
    res.writeHead(200, {
      'Content-Type':types.get(extname(file)), 'Cache-Control':'no-store',
      'Content-Security-Policy':"connect-src 'self'; object-src 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options':'nosniff'
    }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(port, host, () => console.log('Guest playtest at ' + origin + '/  (Ctrl+C to stop)'));
