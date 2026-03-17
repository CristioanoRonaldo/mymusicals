/**
 * My Musicals — Backend Server
 * Node.js built-in modules only (no npm required)
 *
 * Run:  node server.js
 * Then: open http://localhost:3000
 */

const http = require('http');
const fs   = require('fs');
const path = require('path');
const url  = require('url');

const PORT      = process.env.PORT || 3000;
const PUBLIC    = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'data', 'enquiries.json');

/* ── Make sure data directory exists ── */
if (!fs.existsSync(path.join(__dirname, 'data'))) {
  fs.mkdirSync(path.join(__dirname, 'data'));
}
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2));
}

/* ════════════════════════════════════
   MIME TYPES
════════════════════════════════════ */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.ico':  'image/x-icon',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
};

/* ════════════════════════════════════
   HELPERS
════════════════════════════════════ */
function sendJSON(res, status, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    'Content-Type':  'application/json',
    'Content-Length': Buffer.byteLength(payload),
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 1e6) req.destroy(); });
    req.on('end',  () => resolve(body));
    req.on('error', reject);
  });
}

function validate(data) {
  const errors = [];
  if (!data.name    || data.name.trim().length    < 2)  errors.push('name');
  if (!data.phone   || !/^\+?[\d\s\-]{7,15}$/.test(data.phone.trim())) errors.push('phone');
  if (!data.subject || data.subject.trim().length  < 1)  errors.push('subject');
  if (!data.message || data.message.trim().length  < 5)  errors.push('message');
  return errors;
}

function saveEnquiry(entry) {
  try {
    const list = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    list.unshift(entry);          // newest first
    fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2));
    return true;
  } catch (e) {
    console.error('[DB] Write error:', e.message);
    return false;
  }
}

function serveStatic(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      console.log(`  [404] Not found: ${filePath}`);
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found: ' + filePath);
      return;
    }
    const ext  = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    console.log(`  [200] ${filePath.replace(PUBLIC, '')} (${mime.split(';')[0]})`);
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

/* ════════════════════════════════════
   ROUTES
════════════════════════════════════ */
async function handleAPI(req, res, pathname) {

  /* ── OPTIONS preflight ── */
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  /* ──────────────────────────────────
     POST /api/contact
     Submit a new customer enquiry
  ────────────────────────────────── */
  if (pathname === '/api/contact' && req.method === 'POST') {
    let raw;
    try { raw = await readBody(req); }
    catch { return sendJSON(res, 400, { success: false, error: 'Bad request body' }); }

    let data;
    try { data = JSON.parse(raw); }
    catch { return sendJSON(res, 400, { success: false, error: 'Invalid JSON' }); }

    const errors = validate(data);
    if (errors.length) {
      return sendJSON(res, 422, {
        success: false, error: 'Validation failed', fields: errors
      });
    }

    const entry = {
      id:        Date.now().toString(36),
      name:      data.name.trim(),
      phone:     data.phone.trim(),
      email:     (data.email || '').trim(),
      subject:   data.subject.trim(),
      message:   data.message.trim(),
      timestamp: new Date().toISOString(),
      status:    'new',
    };

    const saved = saveEnquiry(entry);
    if (!saved) {
      return sendJSON(res, 500, { success: false, error: 'Storage error' });
    }

    console.log(`[ENQUIRY] #${entry.id} from ${entry.name} (${entry.phone}) — ${entry.subject}`);

    return sendJSON(res, 201, {
      success: true,
      message: 'Enquiry received. We will contact you shortly!',
      id:      entry.id,
    });
  }

  /* ──────────────────────────────────
     GET /api/enquiries
     List all enquiries (admin)
  ────────────────────────────────── */
  if (pathname === '/api/enquiries' && req.method === 'GET') {
    try {
      const list = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
      return sendJSON(res, 200, { success: true, count: list.length, enquiries: list });
    } catch (e) {
      return sendJSON(res, 500, { success: false, error: 'Could not read enquiries' });
    }
  }

  /* ──────────────────────────────────
     GET /api/status
     Health check
  ────────────────────────────────── */
  if (pathname === '/api/status' && req.method === 'GET') {
    let count = 0;
    try { count = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')).length; } catch {}
    return sendJSON(res, 200, {
      success:    true,
      status:     'ok',
      server:     'My Musicals Backend',
      version:    '1.0.0',
      enquiries:  count,
      uptime:     process.uptime().toFixed(1) + 's',
      timestamp:  new Date().toISOString(),
    });
  }

  /* ── 404 for unknown API routes ── */
  return sendJSON(res, 404, { success: false, error: 'API route not found' });
}

/* ════════════════════════════════════
   MAIN REQUEST HANDLER
════════════════════════════════════ */
const server = http.createServer(async (req, res) => {
  const parsed   = url.parse(req.url, true);
  const pathname = parsed.pathname;

  /* API routes */
  if (pathname.startsWith('/api/')) {
    return handleAPI(req, res, pathname);
  }

  /* Admin dashboard */
  if (pathname === '/admin') {
    const adminHtml = buildAdminPage();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(adminHtml);
  }

  /* Static files */
  let filePath = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);

  /* Security: prevent path traversal */
  if (!filePath.startsWith(PUBLIC)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('403 Forbidden');
  }

  /* If path is a directory, try index.html inside it */
  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch { /* file doesn't exist — will 404 below */ }

  serveStatic(res, filePath);
});

/* ════════════════════════════════════
   ADMIN DASHBOARD (built-in HTML page)
════════════════════════════════════ */
function buildAdminPage() {
  let enquiries = [];
  try { enquiries = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')); } catch {}

  const rows = enquiries.length === 0
    ? `<tr><td colspan="6" style="text-align:center;color:#8A7560;padding:2rem">No enquiries yet.</td></tr>`
    : enquiries.map(e => `
      <tr>
        <td>${e.id}</td>
        <td><strong>${esc(e.name)}</strong></td>
        <td><a href="tel:${esc(e.phone)}">${esc(e.phone)}</a></td>
        <td>${esc(e.subject)}</td>
        <td style="max-width:300px">${esc(e.message)}</td>
        <td style="color:#8A7560;font-size:0.8em">${new Date(e.timestamp).toLocaleString('en-IN')}</td>
      </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin — My Musicals</title>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&family=DM+Sans:wght@300;400;500&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#1A1208;color:#F5F0E8;font-family:'DM Sans',sans-serif;padding:0}
  header{background:#0D0A04;border-bottom:1px solid rgba(201,168,76,.15);padding:1.2rem 2rem;display:flex;align-items:center;justify-content:space-between}
  header h1{font-family:'Playfair Display',serif;color:#C9A84C;font-size:1.5rem}
  header a{color:#C9A84C;font-size:0.82rem;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;border:1px solid rgba(201,168,76,.4);padding:.4rem 1rem}
  .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:rgba(201,168,76,.12);margin:1.5rem 2rem}
  .stat{background:#1A1208;padding:1.5rem;text-align:center}
  .stat-num{font-family:'Playfair Display',serif;font-size:2.2rem;font-weight:700;color:#C9A84C;line-height:1}
  .stat-label{color:#8A7560;font-size:.75rem;text-transform:uppercase;letter-spacing:.12em;margin-top:.4rem}
  .section{padding:0 2rem 2rem}
  h2{font-family:'Playfair Display',serif;font-size:1.2rem;margin-bottom:1rem;color:#C9A84C}
  .table-wrap{overflow-x:auto;border:1px solid rgba(201,168,76,.15)}
  table{width:100%;border-collapse:collapse;font-size:.87rem}
  th{background:#0D0A04;color:#C9A84C;font-size:.72rem;letter-spacing:.15em;text-transform:uppercase;padding:.9rem 1rem;text-align:left;border-bottom:1px solid rgba(201,168,76,.15)}
  td{padding:.85rem 1rem;border-bottom:1px solid rgba(201,168,76,.07);vertical-align:top;word-break:break-word}
  tr:hover td{background:rgba(201,168,76,.03)}
  a{color:#C9A84C;text-decoration:none}
  .badge{display:inline-block;background:rgba(74,222,128,.12);color:#4ade80;padding:.2rem .6rem;font-size:.7rem;letter-spacing:.1em;text-transform:uppercase}
  .refresh{color:#8A7560;font-size:.78rem;margin-bottom:1rem}
</style>
</head>
<body>
<header>
  <h1>My Musicals — Admin</h1>
  <a href="/">← Back to Site</a>
</header>
<div class="stats">
  <div class="stat">
    <div class="stat-num">${enquiries.length}</div>
    <div class="stat-label">Total Enquiries</div>
  </div>
  <div class="stat">
    <div class="stat-num">${enquiries.filter(e=>e.status==='new').length}</div>
    <div class="stat-label">New</div>
  </div>
  <div class="stat">
    <div class="stat-num">${enquiries.length ? new Date(enquiries[0].timestamp).toLocaleDateString('en-IN') : '—'}</div>
    <div class="stat-label">Latest</div>
  </div>
</div>
<div class="section">
  <h2>Customer Enquiries</h2>
  <p class="refresh">Showing ${enquiries.length} record(s) — <a href="/admin">Refresh</a></p>
  <div class="table-wrap">
    <table>
      <thead><tr><th>ID</th><th>Name</th><th>Phone</th><th>Subject</th><th>Message</th><th>Received</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
</div>
</body></html>`;
}

function esc(str) {
  return String(str || '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/* ════════════════════════════════════
   START
════════════════════════════════════ */
server.listen(PORT, () => {
  console.log('');
  console.log('  🎸  My Musicals Backend');
  console.log('  ─────────────────────────────────────────');
  console.log(`  🌐  Website  →  http://localhost:${PORT}`);
  console.log(`  🔑  Admin    →  http://localhost:${PORT}/admin`);
  console.log(`  📡  API      →  http://localhost:${PORT}/api/status`);
  console.log('  ─────────────────────────────────────────');
  console.log('  Press Ctrl+C to stop\n');
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.error(`  ❌ Port ${PORT} is already in use. Try PORT=3001 node server.js`);
  } else {
    console.error('  ❌ Server error:', err.message);
  }
  process.exit(1);
});