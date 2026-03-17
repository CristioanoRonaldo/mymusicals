/**
 * My Musicals — Backend Server
 * With secure admin login (session-based)
 *
 * Run:  node server.js
 * Open: http://localhost:3000
 * Admin: http://localhost:3000/admin
 */

const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const url    = require('url');
const crypto = require('crypto');

const PORT      = process.env.PORT || 3000;
const PUBLIC    = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'data', 'enquiries.json');

/* ════════════════════════════════════
   ADMIN CREDENTIALS
   Change these to your own!
════════════════════════════════════ */
const ADMIN_USERNAME = process.env.ADMIN_USER || 'mymusicals';
const ADMIN_PASSWORD = process.env.ADMIN_PASS || 'mymusicals2025';

/* ════════════════════════════════════
   SESSION STORE (in-memory)
════════════════════════════════════ */
const sessions = new Map();

function createSession() {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 1000 * 60 * 60 * 8; // 8 hours
  sessions.set(token, { expires });
  return token;
}

function isValidSession(token) {
  if (!token) return false;
  const session = sessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expires) { sessions.delete(token); return false; }
  return true;
}

function getSessionToken(req) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/admin_session=([a-f0-9]+)/);
  return match ? match[1] : null;
}

/* ════════════════════════════════════
   DATA SETUP
════════════════════════════════════ */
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
    list.unshift(entry);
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
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }
    const ext  = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

function esc(str) {
  return String(str || '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/* ════════════════════════════════════
   LOGIN PAGE
════════════════════════════════════ */
function buildLoginPage(error = '') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin Login — My Musicals</title>
<link href="https://fonts.googleapis.com/css2?family=Lora:wght@600;700&family=Nunito:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{
    min-height:100vh;display:flex;align-items:center;justify-content:center;
    background:#FBF4E8;font-family:'Nunito',sans-serif;
    background-image:radial-gradient(circle,#E2C99A 1.5px,transparent 1.5px);
    background-size:28px 28px;
  }
  .card{
    background:#fff;border-radius:20px;padding:2.8rem 2.4rem;
    width:100%;max-width:420px;
    box-shadow:0 8px 40px rgba(122,68,25,0.15);
    border:1.5px solid #EDD9B0;
  }
  .logo{text-align:center;margin-bottom:2rem}
  .logo-icon{font-size:2.8rem;display:block;margin-bottom:0.5rem}
  .logo h1{font-family:'Lora',serif;color:#4E2A0A;font-size:1.6rem}
  .logo p{color:#A07850;font-size:0.85rem;margin-top:0.3rem}
  .badge{
    display:inline-block;background:#F5EDD8;border:1px solid #E2C99A;
    border-radius:50px;padding:0.3rem 0.9rem;font-size:0.72rem;
    color:#7A4419;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;
    margin-bottom:1.8rem;
  }
  .form-group{margin-bottom:1.1rem}
  label{display:block;font-size:0.75rem;font-weight:700;letter-spacing:0.1em;
    text-transform:uppercase;color:#7A4419;margin-bottom:0.35rem}
  input{
    width:100%;padding:0.85rem 1rem;border:1.5px solid #E2C99A;border-radius:8px;
    font-size:0.95rem;font-family:'Nunito',sans-serif;color:#2C1A0E;
    background:#FDFAF5;outline:none;transition:border-color 0.2s,box-shadow 0.2s;
  }
  input:focus{border-color:#C85C2A;box-shadow:0 0 0 3px rgba(200,92,42,0.12)}
  .error{
    background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;
    padding:0.75rem 1rem;color:#DC2626;font-size:0.85rem;font-weight:600;
    margin-bottom:1.2rem;display:flex;align-items:center;gap:0.5rem;
  }
  button{
    width:100%;padding:0.9rem;background:#C85C2A;color:#fff;border:none;
    border-radius:8px;font-size:0.95rem;font-weight:700;font-family:'Nunito',sans-serif;
    cursor:pointer;transition:background 0.2s,transform 0.2s,box-shadow 0.2s;
    box-shadow:0 4px 14px rgba(200,92,42,0.32);margin-top:0.5rem;
  }
  button:hover{background:#4E2A0A;transform:translateY(-2px);box-shadow:0 6px 18px rgba(200,92,42,0.38)}
  .back{text-align:center;margin-top:1.4rem}
  .back a{color:#A07850;font-size:0.83rem;text-decoration:none;transition:color 0.2s}
  .back a:hover{color:#C85C2A}
</style>
</head>
<body>
<div class="card">
  <div class="logo">
    <span class="logo-icon">🎸</span>
    <h1>My Musicals</h1>
    <p>Admin Dashboard</p>
  </div>
  <div style="text-align:center">
    <span class="badge">🔒 Secure Login</span>
  </div>
  ${error ? `<div class="error">❌ ${esc(error)}</div>` : ''}
  <form method="POST" action="/admin/login">
    <div class="form-group">
      <label for="username">Username</label>
      <input type="text" id="username" name="username" placeholder="Enter username" required autofocus autocomplete="username" />
    </div>
    <div class="form-group">
      <label for="password">Password</label>
      <input type="password" id="password" name="password" placeholder="Enter password" required autocomplete="current-password" />
    </div>
    <button type="submit">Sign In →</button>
  </form>
  <div class="back"><a href="/">← Back to Website</a></div>
</div>
</body>
</html>`;
}

/* ════════════════════════════════════
   ADMIN DASHBOARD PAGE
════════════════════════════════════ */
function buildAdminPage() {
  let enquiries = [];
  try { enquiries = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')); } catch {}

  const rows = enquiries.length === 0
    ? `<tr><td colspan="6" style="text-align:center;color:#A07850;padding:2.5rem;font-style:italic">No enquiries yet. They will appear here when customers submit the contact form.</td></tr>`
    : enquiries.map(e => `
      <tr>
        <td style="font-size:0.75rem;color:#A07850;font-family:monospace">${esc(e.id)}</td>
        <td><strong style="color:#4E2A0A">${esc(e.name)}</strong></td>
        <td><a href="tel:${esc(e.phone)}" style="color:#C85C2A;font-weight:600">${esc(e.phone)}</a>
          ${e.email ? `<br><span style="font-size:0.78rem;color:#A07850">${esc(e.email)}</span>` : ''}
        </td>
        <td><span class="tag">${esc(e.subject)}</span></td>
        <td style="max-width:280px;color:#6B4226;font-size:0.88rem">${esc(e.message)}</td>
        <td style="color:#A07850;font-size:0.78rem;white-space:nowrap">${new Date(e.timestamp).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</td>
      </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin Dashboard — My Musicals</title>
<link href="https://fonts.googleapis.com/css2?family=Lora:wght@600;700&family=Nunito:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#FBF4E8;font-family:'Nunito',sans-serif;color:#2C1A0E;min-height:100vh}
  header{
    background:#fff;border-bottom:1.5px solid #EDD9B0;
    padding:1rem 2rem;display:flex;align-items:center;justify-content:space-between;
    box-shadow:0 2px 12px rgba(122,68,25,0.08);position:sticky;top:0;z-index:10;
  }
  .header-left{display:flex;align-items:center;gap:0.7rem}
  .header-left span{font-size:1.6rem}
  header h1{font-family:'Lora',serif;color:#4E2A0A;font-size:1.3rem}
  header p{font-size:0.78rem;color:#A07850;margin-top:0.1rem}
  .header-right{display:flex;gap:0.8rem;align-items:center}
  .btn-logout{
    background:#FEF2F2;color:#DC2626;border:1px solid #FECACA;
    padding:0.45rem 1rem;border-radius:6px;font-size:0.82rem;font-weight:700;
    text-decoration:none;transition:background 0.2s;
  }
  .btn-logout:hover{background:#DC2626;color:#fff}
  .btn-back{
    color:#A07850;font-size:0.82rem;text-decoration:none;font-weight:600;
    border:1px solid #E2C99A;padding:0.45rem 1rem;border-radius:6px;
    transition:color 0.2s,border-color 0.2s;
  }
  .btn-back:hover{color:#C85C2A;border-color:#C85C2A}

  .stats{
    display:grid;grid-template-columns:repeat(3,1fr);gap:1.2rem;
    padding:1.5rem 2rem;
  }
  .stat{
    background:#fff;border:1.5px solid #EDD9B0;border-radius:14px;
    padding:1.4rem 1.5rem;text-align:center;
    box-shadow:0 2px 8px rgba(122,68,25,0.07);
    transition:transform 0.2s;
  }
  .stat:hover{transform:translateY(-3px)}
  .stat-num{font-family:'Lora',serif;font-size:2.2rem;font-weight:700;color:#C85C2A;line-height:1}
  .stat-label{color:#A07850;font-size:0.74rem;text-transform:uppercase;letter-spacing:0.14em;margin-top:0.4rem;font-weight:700}

  .content{padding:0 2rem 2.5rem}
  .content-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem}
  .content-header h2{font-family:'Lora',serif;font-size:1.2rem;color:#4E2A0A}
  .refresh-btn{
    background:#F5EDD8;border:1.5px solid #E2C99A;border-radius:6px;
    padding:0.4rem 1rem;font-size:0.8rem;font-weight:700;color:#7A4419;
    text-decoration:none;transition:background 0.2s;cursor:pointer;
  }
  .refresh-btn:hover{background:#E2C99A}

  .table-wrap{
    background:#fff;border:1.5px solid #EDD9B0;border-radius:14px;
    overflow:hidden;box-shadow:0 2px 12px rgba(122,68,25,0.07);overflow-x:auto;
  }
  table{width:100%;border-collapse:collapse;font-size:0.88rem}
  th{
    background:#F5EDD8;color:#7A4419;font-size:0.71rem;
    letter-spacing:0.15em;text-transform:uppercase;
    padding:0.9rem 1rem;text-align:left;
    border-bottom:1.5px solid #EDD9B0;font-weight:700;
  }
  td{padding:0.9rem 1rem;border-bottom:1px solid #F5EDD8;vertical-align:top;word-break:break-word}
  tr:last-child td{border-bottom:none}
  tr:hover td{background:#FDFAF5}
  .tag{
    display:inline-block;background:#FBF4E8;border:1px solid #E2C99A;
    border-radius:50px;padding:0.2rem 0.7rem;font-size:0.76rem;
    color:#7A4419;font-weight:700;text-transform:capitalize;
  }
  .empty-state{text-align:center;padding:3rem;color:#A07850}
  .empty-state .icon{font-size:3rem;display:block;margin-bottom:1rem;opacity:0.5}

  footer-note{display:block;text-align:center;padding:1.5rem;color:#A07850;font-size:0.78rem}
</style>
</head>
<body>

<header>
  <div class="header-left">
    <span>🎸</span>
    <div>
      <h1>My Musicals — Admin</h1>
      <p>Customer Enquiries Dashboard</p>
    </div>
  </div>
  <div class="header-right">
    <a href="/" class="btn-back">← Website</a>
    <a href="/admin/logout" class="btn-logout">🚪 Logout</a>
  </div>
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
    <div class="stat-num">${enquiries.length ? new Date(enquiries[0].timestamp).toLocaleDateString('en-IN',{day:'numeric',month:'short'}) : '—'}</div>
    <div class="stat-label">Latest Enquiry</div>
  </div>
</div>

<div class="content">
  <div class="content-header">
    <h2>📋 All Enquiries</h2>
    <a href="/admin" class="refresh-btn">🔄 Refresh</a>
  </div>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Customer</th>
          <th>Contact</th>
          <th>Topic</th>
          <th>Message</th>
          <th>Received</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
</div>

<footer-note>Logged in as <strong>${esc(ADMIN_USERNAME)}</strong> · Session expires in 8 hours · <a href="/admin/logout" style="color:#C85C2A">Logout</a></footer-note>

</body>
</html>`;
}

/* ════════════════════════════════════
   PARSE FORM BODY (URL-encoded)
════════════════════════════════════ */
function parseFormBody(raw) {
  const result = {};
  raw.split('&').forEach(pair => {
    const [k, v] = pair.split('=');
    if (k) result[decodeURIComponent(k.replace(/\+/g,' '))] = decodeURIComponent((v||'').replace(/\+/g,' '));
  });
  return result;
}

/* ════════════════════════════════════
   MAIN REQUEST HANDLER
════════════════════════════════════ */
const server = http.createServer(async (req, res) => {
  const parsed   = url.parse(req.url, true);
  const pathname = parsed.pathname;

  /* ── API routes ── */
  if (pathname.startsWith('/api/')) {
    return handleAPI(req, res, pathname);
  }

  /* ── Admin logout ── */
  if (pathname === '/admin/logout') {
    const token = getSessionToken(req);
    if (token) sessions.delete(token);
    res.writeHead(302, {
      'Location': '/admin/login',
      'Set-Cookie': 'admin_session=; Path=/; HttpOnly; Max-Age=0'
    });
    return res.end();
  }

  /* ── Admin login GET ── */
  if (pathname === '/admin/login' && req.method === 'GET') {
    // Already logged in? Redirect to dashboard
    if (isValidSession(getSessionToken(req))) {
      res.writeHead(302, { 'Location': '/admin' });
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(buildLoginPage());
  }

  /* ── Admin login POST ── */
  if (pathname === '/admin/login' && req.method === 'POST') {
    let raw = '';
    try { raw = await readBody(req); } catch {}
    const body = parseFormBody(raw);

    if (body.username === ADMIN_USERNAME && body.password === ADMIN_PASSWORD) {
      const token = createSession();
      res.writeHead(302, {
        'Location': '/admin',
        'Set-Cookie': `admin_session=${token}; Path=/; HttpOnly; Max-Age=28800; SameSite=Strict`
      });
      return res.end();
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(buildLoginPage('Incorrect username or password. Please try again.'));
    }
  }

  /* ── Admin dashboard (protected) ── */
  if (pathname === '/admin') {
    if (!isValidSession(getSessionToken(req))) {
      res.writeHead(302, { 'Location': '/admin/login' });
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(buildAdminPage());
  }

  /* ── Static files ── */
  let filePath = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(PUBLIC)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('403 Forbidden');
  }
  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch {}

  serveStatic(res, filePath);
});

/* ════════════════════════════════════
   API HANDLER
════════════════════════════════════ */
async function handleAPI(req, res, pathname) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  if (pathname === '/api/contact' && req.method === 'POST') {
    let raw;
    try { raw = await readBody(req); }
    catch { return sendJSON(res, 400, { success: false, error: 'Bad request body' }); }

    let data;
    try { data = JSON.parse(raw); }
    catch { return sendJSON(res, 400, { success: false, error: 'Invalid JSON' }); }

    const errors = validate(data);
    if (errors.length) {
      return sendJSON(res, 422, { success: false, error: 'Validation failed', fields: errors });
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
    if (!saved) return sendJSON(res, 500, { success: false, error: 'Storage error' });

    console.log(`[ENQUIRY] #${entry.id} from ${entry.name} (${entry.phone}) — ${entry.subject}`);
    return sendJSON(res, 201, {
      success: true,
      message: 'Enquiry received. We will contact you shortly!',
      id:      entry.id,
    });
  }

  if (pathname === '/api/status' && req.method === 'GET') {
    let count = 0;
    try { count = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')).length; } catch {}
    return sendJSON(res, 200, {
      success: true, status: 'ok', server: 'My Musicals Backend',
      enquiries: count, uptime: process.uptime().toFixed(1) + 's',
      timestamp: new Date().toISOString(),
    });
  }

  return sendJSON(res, 404, { success: false, error: 'API route not found' });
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
  console.log(`  👤  Username →  ${ADMIN_USERNAME}`);
  console.log(`  🔒  Password →  ${ADMIN_PASSWORD}`);
  console.log('  ─────────────────────────────────────────');
  console.log('  Press Ctrl+C to stop\n');
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.error(`  ❌ Port ${PORT} already in use. Try PORT=3001 node server.js`);
  } else {
    console.error('  ❌ Server error:', err.message);
  }
  process.exit(1);
});