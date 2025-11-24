/* Netlify Function: API mock for design mode (in-memory) */

const headers = {
  'Access-Control-Allow-Origin': 'https://inventario-nayeli.netlify.app',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// In-memory stores
// password_hash se usa aquí como texto plano solo para modo diseño (NO para producción real)
let USERS = [{ id: 1, username: 'admin', role: 'admin', password_hash: 'admin' }];
let USER_SEQ = 2;

class Product {
  constructor(id, code, name, price, min_stock = 0) {
    this.id = id; this.code = code; this.name = name; this.price = Number(price || 0);
    this.stock = 0; this.min_stock = Number(min_stock||0); this.image_url = null;
  }
}
let PRODUCTS = []; let PRODUCT_SEQ = 1;

let CASH = { open:false, session_id:null, opening_amount:0, in:0, out:0, sales:0 };
let CASH_SEQ = 1;

let SALES_ITEMS = []; let SALE_ID_SEQ = 1;
let CLIENTS = []; let CLIENT_SEQ = 1;

function json(statusCode, body, extraHeaders={}){
  return { statusCode, headers: { 'Content-Type':'application/json; charset=utf-8', ...headers, ...extraHeaders }, body: JSON.stringify(body) };
}
function text(statusCode, body, extraHeaders={}){ return { statusCode, headers: { 'Content-Type':'text/plain; charset=utf-8', ...headers, ...extraHeaders }, body: String(body) }; }
function html(statusCode, body, extraHeaders={}){ return { statusCode, headers: { 'Content-Type':'text/html; charset=utf-8', ...headers, ...extraHeaders }, body: String(body) }; }

function parseQuery(url){ try{ const u = new URL(url); return Object.fromEntries(u.searchParams.entries()); }catch{ return {}; } }

exports.handler = async (event) => {
  // CORS preflight
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers };

  // Robust path extraction: support both '/.netlify/functions/api/*' and '/api/*'
  const pathname = (()=>{ try{ return new URL(event.rawUrl).pathname; }catch{ return event.path||''; } })();
  let path = pathname
    .replace(/^\/.netlify\/functions\/api/i, '')
    .replace(/^\/api/i, '')
    || '/';
  if (!path.startsWith('/')) path = '/'+path;
  const method = event.httpMethod.toUpperCase();

  // Health
  if (path === '/health' && method === 'GET') return json(200, { status:'ok', time: new Date().toISOString() });

  // Root
  if (path === '/' && method === 'GET') return json(200, { message: 'Hello World' });

  // Auth
  if (path === '/auth/login' && method === 'POST'){
    const ctype = (event.headers['content-type']||'').toLowerCase();
    const bodyRaw = event.isBase64Encoded ? Buffer.from(event.body||'', 'base64').toString('utf8') : (event.body||'');
    let params = {};
    try{
      if (ctype.includes('application/json')) {
        params = JSON.parse(bodyRaw||'{}');
      } else if (ctype.includes('application/x-www-form-urlencoded')) {
        params = Object.fromEntries(new URLSearchParams(bodyRaw||''));
      } else if (ctype.includes('multipart/form-data')) {
        // Minimal multipart parser for small text fields (username, password, grant_type)
        const m = /boundary=(.*)$/i.exec(ctype);
        const boundary = m && m[1] ? m[1] : null;
        if (boundary) {
          const parts = bodyRaw.split('--'+boundary);
          const out = {};
          for (const part of parts) {
            if (!part || part === '--' || part === '--\r\n') continue;
            const [rawHeaders, ...rest] = part.split('\r\n\r\n');
            const value = (rest.join('\r\n\r\n')||'').replace(/\r\n--$/, '').replace(/\r\n$/, '');
            const nameMatch = /name="([^"]+)"/i.exec(rawHeaders||'');
            if (nameMatch && nameMatch[1]) {
              out[nameMatch[1]] = value;
            }
          }
          params = out;
        } else {
          params = {};
        }
      } else {
        params = Object.fromEntries(new URLSearchParams(bodyRaw||''));
      }
    }catch(_e){ params = {}; }
    const { username, password } = params;
    // Modo demo en Netlify: no dependemos del estado en memoria, que puede
    // reiniciarse entre peticiones. Solo distinguimos admin/admin vs resto.
    if (username === 'admin' && password === 'admin'){
      return json(200, { access_token: 'dev', role: 'admin' });
    }
    if (username){
      // Cualquier otro usuario se trata como cajero en modo demo
      return json(200, { access_token: 'dev', role: 'cajero' });
    }
    return json(401, { detail:'invalid_credentials' });
  }
  if (path === '/auth/users' && method === 'GET') return json(200, USERS);
  if (path === '/auth/users' && method === 'POST'){
    const { username, password, role='cajero' } = parseQuery(event.rawUrl);
    if (!username) return json(400, { detail:'username_required' });
    if (USERS.some(u=>u.username===username)) return json(400, { detail:'username_exists' });
    // Guardamos la contraseña en texto plano solo para este mock en Netlify
    const user = { id: USER_SEQ++, username, role, password_hash: password || '' };
    USERS.push(user); return json(200, { status:'ok', id: user.id });
  }
  if (path.startsWith('/auth/users/') && path.endsWith('/role') && method==='PUT'){
    const userId = Number(path.split('/')[3]);
    const { role } = parseQuery(event.rawUrl);
    const u = USERS.find(x=>x.id===userId); if(!u) return json(404,{detail:'user_not_found'});
    u.role = role || u.role; return json(200, { status:'ok' });
  }

  // Products
  if (path === '/products/' && method==='GET'){
    const { q='', skip='0', limit='20' } = parseQuery(event.rawUrl);
    const ql = (q||'').toLowerCase();
    const items = ql ? PRODUCTS.filter(p=>p.name.toLowerCase().includes(ql) || p.code.toLowerCase().includes(ql)) : PRODUCTS;
    const s = Number(skip)||0; const l = Number(limit)||20;
    return json(200, items.slice(s, s+l).map(p=>({...p})));
  }
  if (path === '/products/count' && method==='GET'){
    const { q='' } = parseQuery(event.rawUrl);
    const ql = (q||'').toLowerCase();
    const items = ql ? PRODUCTS.filter(p=>p.name.toLowerCase().includes(ql) || p.code.toLowerCase().includes(ql)) : PRODUCTS;
    return json(200, { total: items.length });
  }
  if (path === '/products/' && method==='POST'){
    const { code, name, price='0', min_stock='0' } = parseQuery(event.rawUrl);
    if (!code || !name) return json(400, { detail:'missing_fields' });
    if (PRODUCTS.some(p=>p.code===code)) return json(400,{detail:'code_exists'});
    const p = new Product(PRODUCT_SEQ++, code, name, Number(price), Number(min_stock));
    PRODUCTS.push(p); return json(200, p);
  }
  if (path.startsWith('/products/') && method==='PUT'){
    const prodId = Number(path.split('/')[2]);
    const { name, price, min_stock='0' } = parseQuery(event.rawUrl);
    const p = PRODUCTS.find(x=>x.id===prodId); if(!p) return json(404,{detail:'product_not_found'});
    p.name = name ?? p.name; p.price = Number(price ?? p.price); p.min_stock = Number(min_stock ?? p.min_stock);
    return json(200, { status:'ok' });
  }
  if (path.startsWith('/products/') && path.endsWith('/image') && method==='POST'){
    // Netlify functions are stateless; no persistimos el archivo real, pero
    // asignamos un placeholder legible con el código del producto para que
    // el frontend siempre muestre un thumbnail.
    const prodId = Number(path.split('/')[2]);
    const p = PRODUCTS.find(x=>x.id===prodId); if(!p) return json(404,{detail:'product_not_found'});
    const code = (p.code || 'P').toUpperCase();
    const label = encodeURIComponent(code.slice(0, 3));
    // Placeholder 80x80, fondo naranja y texto blanco
    p.image_url = `https://via.placeholder.com/80x80/EA580C/FFFFFF?text=${label}`;
    return json(200, { status:'ok', image_url: p.image_url });
  }

  // Inventory
  if (path === '/inventory/in' && method==='POST'){
    const { product_id, quantity } = parseQuery(event.rawUrl);
    const p = PRODUCTS.find(x=>x.id===Number(product_id)); if(!p) return json(404,{detail:'product_not_found'});
    const q = Number(quantity||0); if(!(q>0)) return json(400,{detail:'invalid_quantity'});
    p.stock += q; return json(200, { status:'ok', stock: p.stock });
  }
  if (path === '/inventory/out' && method==='POST'){
    const { product_id, quantity } = parseQuery(event.rawUrl);
    const p = PRODUCTS.find(x=>x.id===Number(product_id)); if(!p) return json(404,{detail:'product_not_found'});
    const q = Number(quantity||0); if(!(q>0)) return json(400,{detail:'invalid_quantity'});
    if (p.stock - q < 0) return json(400,{detail:'insufficient_stock'});
    p.stock -= q; return json(200, { status:'ok', stock: p.stock });
  }

  // Cash
  if (path === '/cash/status' && method==='GET'){
    if (!CASH.open) return json(200, { open:false });
    return json(200, { open:true, session_id:CASH.session_id, amount:Number(CASH.opening_amount) });
  }
  if (path === '/cash/summary' && method==='GET'){
    if (!CASH.open) return json(200, { open:false });
    const expected = Number(CASH.opening_amount) + Number(CASH.in) + Number(CASH.sales) - Number(CASH.out);
    return json(200, { open:true, opening_amount:Number(CASH.opening_amount), in:Number(CASH.in), out:Number(CASH.out), sales:Number(CASH.sales), expected });
  }
  if (path === '/cash/open' && method==='POST'){
    const { opening_amount='0' } = parseQuery(event.rawUrl);
    if (CASH.open) return json(400,{detail:'already_open'});
    CASH = { open:true, session_id:CASH_SEQ++, opening_amount:Number(opening_amount||0), in:0, out:0, sales:0 };
    return json(200, { status:'ok', session_id: CASH.session_id });
  }
  if (path === '/cash/close' && method==='POST'){
    if (!CASH.open) return json(400,{detail:'not_open'});
    const { closing_amount } = parseQuery(event.rawUrl);
    const expected = Number(CASH.opening_amount) + Number(CASH.in) + Number(CASH.sales) - Number(CASH.out);
    const diff = (closing_amount!==undefined && closing_amount!==null) ? (Number(closing_amount)-expected) : null;
    CASH = { open:false, session_id:null, opening_amount:0, in:0, out:0, sales:0 };
    return json(200, { status:'ok', expected, closing_diff: diff });
  }

  // Sales
  if (path === '/sales/' && method==='POST'){
    // Accept list of items in body (JSON or list) – optional, not used by frontend design
    try{ const body = event.headers['content-type']?.includes('application/json') ? JSON.parse(event.body||'[]') : []; (body.items||body).forEach(()=>{}); }catch{}
    return json(200, { status:'ok', total:0, sale_id: SALE_ID_SEQ++ });
  }
  if (path === '/sales/quick.html' && method==='GET'){
    const { items='' } = parseQuery(event.rawUrl);
    if (!items) return html(400, 'no_items');
    const parts = items.split(',').map(s=>s.trim()).filter(Boolean);
    let rows = []; let total=0; const saleId = SALE_ID_SEQ++;
    for(const part of parts){ const [pid, qty, price] = part.split(':');
      const p = PRODUCTS.find(x=>x.id===Number(pid)); if(!p) return html(404, 'product_not_found');
      const q = Number(qty||0), pr = Number(price||0);
      if(!(q>0)) return html(400, 'invalid_quantity');
      if (p.stock - q < 0) return html(400, 'insufficient_stock');
      p.stock -= q; const sub = q*pr; total += sub; rows.push({ code:p.code, name:p.name, qty:q, price:pr, sub });
    }
    CASH.sales = Number(CASH.sales||0) + Number(total||0);
    const lines = rows.map(r=>`<tr><td>${r.code}</td><td>${r.name}</td><td style='text-align:right'>${r.qty}</td><td style='text-align:right'>${r.price.toFixed(2)}</td><td style='text-align:right'>${r.sub.toFixed(2)}</td></tr>`).join('');
    const htmlDoc = `<!doctype html><html lang='es'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Factura #${saleId}</title><style>body{font-family:Arial,sans-serif;margin:20px;}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:6px;font-size:12px}th{background:#f5f5f5;text-align:left}.total{text-align:right;font-weight:bold;padding-top:8px}@media print{button#printBtn{display:none}}</style></head><body><h2>Factura Venta #${saleId}</h2><div class='meta'>${new Date().toLocaleString()}</div><table><thead><tr><th>Código</th><th>Producto</th><th style='text-align:right'>Cant</th><th style='text-align:right'>Precio</th><th style='text-align:right'>Subtotal</th></tr></thead><tbody>${lines}</tbody></table><div class='total'>TOTAL: ${total.toFixed(2)}</div><button id='printBtn' onclick='window.print()'>Imprimir</button><script>setTimeout(function(){try{window.print()}catch(e){}},350);</script></body></html>`;
    return html(200, htmlDoc, { 'Cache-Control':'no-store' });
  }

  // Clients
  if (path === '/clients/' && method==='GET'){
    const { q='' } = parseQuery(event.rawUrl);
    const ql = (q||'').toLowerCase();
    const items = ql ? CLIENTS.filter(c=>c.name.toLowerCase().includes(ql) || (c.document||'').toLowerCase().includes(ql)) : CLIENTS;
    return json(200, items.map(c=>({...c})));
  }
  if (path === '/clients/' && method==='POST'){
    const { name, document='' } = parseQuery(event.rawUrl);
    if (!name) return json(400, { detail:'name_required' });
    const c = { id: CLIENT_SEQ++, name, document: document||null };
    CLIENTS.push(c); return json(200, { status:'ok', id:c.id });
  }

  // Alerts
  if (path === '/alerts/low-stock' && method==='GET'){
    const { limit='20' } = parseQuery(event.rawUrl);
    const items = PRODUCTS.filter(p=> Number(p.min_stock||0) >= 0 && Number(p.stock) <= Number(p.min_stock||0));
    items.sort((a,b)=> (Number(a.stock)-Number(a.min_stock||0)) - (Number(b.stock)-Number(b.min_stock||0)) );
    return json(200, items.slice(0, Math.max(1, Number(limit)||20)).map(p=>({ id:p.id, code:p.code, name:p.name, stock:Number(p.stock), min_stock:Number(p.min_stock||0) })));
  }

  // History
  if (path === '/history/sale-items' && method==='GET'){
    // This mock returns items from SALES_ITEMS if implemented; current quick.html path appends directly to invoice only.
    return json(200, SALES_ITEMS.map(x=>({ ...x })));
  }
  if (path === '/history/sale-items.csv' && method==='GET'){
    const lines = ['fecha,codigo,producto,cantidad,precio,subtotal,venta'];
    const csv = lines.join('\n');
    return { statusCode: 200, headers: { 'Content-Type':'text/csv; charset=utf-8', ...headers }, body: csv };
  }

  return json(404, { detail:'not_found', path, method });
};
