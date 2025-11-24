'use strict';

// Simple state
let token = null;
let role = 'admin';

// Utils
function showToast(msg, type='info'){
  const t = document.getElementById('toast');
  if(!t) return alert(msg);
  t.textContent = msg;
  t.style.display = 'block';
  t.style.background = type==='success' ? '#16a34a' : type==='error' ? '#dc2626' : '#1f2937';
  setTimeout(()=>{ t.style.display='none'; }, 2200);
}

// Modal helpers (simple custom modal)
let _modalKeyHandler = null;
let _lastFocusedEl = null;
function openModal(title, contentHtml, onMount){
  const root = document.getElementById('modalRoot'); if(!root) return;
  const wrap = document.createElement('div');
  wrap.id = 'modalBackdrop';
  wrap.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" tabindex="-1">
        <div class="modal-header">
          <h4 id="modalTitle">${title}</h4>
          <button class="btn btn-secondary" id="modalCloseBtn">X</button>
        </div>
        <div class="modal-body">${contentHtml}</div>
      </div>
    </div>`;
  root.appendChild(wrap);
  const closeBtn = wrap.querySelector('#modalCloseBtn');
  closeBtn.addEventListener('click', closeModal);
  // ESC para cerrar
  _modalKeyHandler = (e)=>{ if(e.key==='Escape'){ closeModal(); } };
  document.addEventListener('keydown', _modalKeyHandler);
  // Enfoque inicial
  try{ _lastFocusedEl = document.activeElement; }catch(_e){ _lastFocusedEl = null; }
  setTimeout(()=>{
    const card = wrap.querySelector('.modal-card');
    const first = wrap.querySelector('input, select, textarea, button');
    try{ if(card) card.focus(); if(first) first.focus(); }catch(_e){}
  }, 50);
  if(typeof onMount==='function'){ onMount(wrap); }
}
function closeModal(){
  const root = document.getElementById('modalRoot'); if(!root) return;
  const el = document.getElementById('modalBackdrop'); if(el) el.remove();
  if(_modalKeyHandler){ try{ document.removeEventListener('keydown', _modalKeyHandler); }catch(_e){} _modalKeyHandler=null; }
  // Restaurar el foco al elemento previo
  try{ if(_lastFocusedEl && typeof _lastFocusedEl.focus==='function') { _lastFocusedEl.focus(); } }catch(_e){}
  _lastFocusedEl = null;
}

function parseJwt(raw){
  try{
    const base = raw.split('.')[1]; if(!base) return null;
    const b64 = base.replace(/-/g,'+').replace(/_/g,'/');
    const pad = b64 + '==='.slice((b64.length + 3) % 4);
    return JSON.parse(atob(pad));
  }catch(_e){ return null; }
}

function getAuthHeaders(extra={}){
  const h = {...extra}; if(token) h['Authorization'] = 'Bearer '+token; return h;
}

function setRoleFromToken(){
  try{
    const stored = localStorage.getItem('token');
    token = stored || null;
    const p = stored ? parseJwt(stored) : null;
    role = (p && p.role) ? p.role : (localStorage.getItem('role') || 'admin');
    if(role) try{ localStorage.setItem('role', role); }catch(_e){}
  }catch(_e){}
}

function requireAuth(){
  setRoleFromToken();
  if(!token){ window.location.hash = '#/login'; return false; }
  return true;
}

function applyNavVisibility(){
  const nav = document.getElementById('navLinks');
  if(nav) nav.style.display = token ? 'flex' : 'none';
  const navHome = document.getElementById('navHome');
  const navProducts = document.getElementById('navProducts');
  const navSales = document.getElementById('navSales');
  const navCash = document.getElementById('navCash');
  const navHistory = document.getElementById('navHistory');
  const navClients = document.getElementById('navClients');
  const navUsers = document.getElementById('navUsers');
  if(role === 'admin'){
    if(navHome) navHome.style.display = 'inline-block';
    if(navProducts) navProducts.style.display = 'inline-block';
    if(navSales) navSales.style.display = 'inline-block';
    if(navCash) navCash.style.display = 'inline-block';
    if(navHistory) navHistory.style.display = 'inline-block';
    if(navClients) navClients.style.display = 'inline-block';
    if(navUsers) navUsers.style.display = 'inline-block';
  }else{
    if(navHome) navHome.style.display = 'none';
    if(navProducts) navProducts.style.display = 'inline-block';
    if(navSales) navSales.style.display = 'inline-block';
    if(navCash) navCash.style.display = 'inline-block';
    if(navHistory) navHistory.style.display = 'none';
    if(navClients) navClients.style.display = 'none';
    if(navUsers) navUsers.style.display = 'none';
  }
}

async function login(){
  const u = document.getElementById('username').value;
  const p = document.getElementById('password').value;
  const form = new URLSearchParams();
  form.append('username', u); form.append('password', p); form.append('grant_type','password');
  let res;
  try{ res = await fetch(`${window.API_BASE}/api/auth/login`, {method:'POST', body: form}); }
  catch(_e){ showToast('Sin conexión','error'); return; }
  if(!res.ok){ showToast('Credenciales inválidas','error'); return; }
  const data = await res.json();
  token = data.access_token; try{ localStorage.setItem('token', token); if(data.role) localStorage.setItem('role', data.role); }catch(_e){}
  showToast('Sesión iniciada','success');
  window.location.hash = '#/home';
}

function logout(){ try{ localStorage.removeItem('token'); }catch(_e){} token=null; window.location.hash = '#/login'; }

// Views
function renderLogin(){
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="grid grid-2">
      <div class="card">
        <h3>Login</h3>
        <div class="grid">
          <input id="username" class="input" placeholder="Usuario" value="admin" />
          <input id="password" type="password" class="input" placeholder="Contraseña" value="admin" />
          <button class="btn btn-primary" onclick="login()">Entrar</button>
          <div class="small">Usuario inicial: admin / admin</div>
        </div>
      </div>
      <div class="card">
        <h3>Alertas de bajo stock</h3>
        <ul id="alerts" class="small"></ul>
      </div>
    </div>`;
  loadAlerts();
  applyNavVisibility();
}

async function loadAlerts(){
  const ul = document.getElementById('alerts');
  if(!ul) return;
  ul.innerHTML = '<li class="small">Cargando...</li>';
  try{
    const res = await fetch(`${window.API_BASE}/api/alerts/low-stock`);
    const items = await res.json();
    ul.innerHTML = '';
    items.forEach(a=>{
      const li = document.createElement('li');
      let badge = a.stock < 5 ? 'badge badge-danger' : (a.stock < 15 ? 'badge badge-warning' : 'badge');
      li.innerHTML = `${a.code} - ${a.name} <span class="${badge}">${a.stock}/${a.min_stock}</span>`;
      ul.appendChild(li);
    });
    if(items.length===0){ ul.innerHTML = '<li class="small">Sin alertas</li>'; }
  }catch(_e){ ul.innerHTML = '<li class="small">Error al cargar</li>'; }
}

async function buscar(){
  const q = document.getElementById('q').value || '';
  const tbody = document.getElementById('results');
  tbody.innerHTML = `<tr><td colspan="5" class="small">Cargando...</td></tr>`;
  let items = [];
  try{
    const res = await fetch(`${window.API_BASE}/api/products/?q=${encodeURIComponent(q)}&skip=0&limit=20`);
    items = await res.json();
  }catch(_e){ tbody.innerHTML = `<tr><td colspan="5" class="small">Error</td></tr>`; return; }
  tbody.innerHTML = '';
  items.forEach(p=>{
    const tr = document.createElement('tr');
    const imgUrl = p.image_url ? `${window.API_BASE || ''}${p.image_url}` : '';
    const img = imgUrl ? `<img src="${imgUrl}" alt="${p.name}" loading="lazy" decoding="async" style="width:36px;height:36px;object-fit:cover;border-radius:4px;margin-right:8px">` : '';
    tr.innerHTML = `<td>${p.code}</td><td style="display:flex;align-items:center">${img}${p.name}</td><td>${p.stock}</td><td>BS${Number(p.price).toFixed(2)}</td><td><button class="btn btn-secondary btn-sm" onclick="addToCart(${p.id}, '${p.name.replace(/'/g,"\\'")}', ${p.price}, '${(p.image_url||'').replace(/'/g,"\\'")}')">Agregar</button></td>`;
    tbody.appendChild(tr);
  });
  if(items.length===0){ tbody.innerHTML = `<tr><td colspan="5" class="small">Sin resultados</td></tr>`; }
}

let cart = [];
function saveCart(){
  try{ sessionStorage.setItem('cart', JSON.stringify(cart)); }catch(_e){}
}
function loadCart(){
  try{
    const raw = sessionStorage.getItem('cart');
    if(raw){ const parsed = JSON.parse(raw); if(Array.isArray(parsed)) cart = parsed; }
  }catch(_e){}
}
function addToCart(id, name, price, image_url){
  const ex = cart.find(i=>i.product_id===id);
  if(ex) { ex.quantity++; if(image_url && !ex.image_url) ex.image_url = image_url; }
  else cart.push({product_id:id, name, quantity:1, price, image_url});
  saveCart();
  renderCart();
}
function renderCart(){
  const tbody = document.getElementById('cart'); if(!tbody) return;
  tbody.innerHTML = '';
  let total = 0;
  cart.forEach((i,idx)=>{
    const sub = i.price*i.quantity; total += sub;
    const tr = document.createElement('tr');
    const img = i.image_url ? `<img src="${i.image_url}" alt="${i.name}" loading="lazy" decoding="async" style="width:28px;height:28px;object-fit:cover;border-radius:4px;margin-right:6px">` : '';
    tr.innerHTML = `<td style="display:flex;align-items:center">${img}${i.name}</td><td><input type="number" value="${i.quantity}" min="1" class="input" style="width:80px"></td><td>BS${i.price.toFixed(2)}</td><td>BS${sub.toFixed(2)}</td><td><button class="btn btn-secondary" onclick="(cart.splice(${idx},1),renderCart())">X</button></td>`;
    tr.querySelector('input').addEventListener('change', (e)=>{ i.quantity = parseInt(e.target.value||1); renderCart(); });
    tbody.appendChild(tr);
  });
  if(cart.length===0){ const tr = document.createElement('tr'); tr.innerHTML = `<td colspan="5" class="small">Carrito vacío</td>`; tbody.appendChild(tr); }
  const totalEl = document.getElementById('total'); if(totalEl) totalEl.textContent = total.toFixed(2);
  const btn = document.getElementById('btnFacturar'); if(btn) btn.disabled = cart.length===0;
  saveCart();
}

async function vender(){
  if(!requireAuth()) return;
  if(cart.length===0){ showToast('Carrito vacío','warning'); return; }
  const btn = document.getElementById('btnFacturar'); if(btn){ btn.disabled=true; btn.textContent='Procesando...'; }
  // Open a blank tab synchronously to avoid popup blockers
  let printWin = null;
  try{ printWin = window.open('', '_blank'); }catch(_e){}
  try{
    const itemsParam = cart.map(i=>`${i.product_id}:${i.quantity}:${i.price}`).join(',');
    if(!itemsParam){ throw new Error('no_items'); }
    const url = `${window.API_BASE}/api/sales/quick.html?items=${encodeURIComponent(itemsParam)}`;
    try{
      if(printWin && !printWin.closed){ printWin.location.href = url; }
      else if(window.open(url, '_blank') == null){ window.location.href = url; }
    }catch(_e){ window.location.href = url; }
    showToast('Venta OK. Abriendo factura...','success');
    cart = []; saveCart(); renderCart(); buscar(); loadAlerts();
  }catch(e){
    try{ console.error('Venta error', e); }catch(_ce){}
    const msg = (e && e.message) ? String(e.message).slice(0,180) : 'Error';
    showToast('No se pudo facturar: '+msg,'error');
    try{ if(printWin && !printWin.closed) printWin.close(); }catch(_e){}
  }
  if(btn){ btn.disabled=false; btn.textContent='Facturar'; }
}

function renderHome(){
  if(!requireAuth()) return;
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="grid grid-2">
      <div class="card">
        <h3>Buscar productos</h3>
        <div class="grid">
          <input id="q" class="input" placeholder="Nombre o código" />
          <button class="btn btn-secondary" onclick="buscar()">Buscar</button>
          <table class="table">
            <thead><tr><th>Código</th><th>Nombre</th><th>Stock</th><th>Precio</th><th></th></tr></thead>
            <tbody id="results"></tbody>
          </table>
        </div>
      </div>
      <div class="card">
        <h3>Carrito</h3>
        <table class="table">
          <thead><tr><th>Prod</th><th>Cant</th><th>Precio</th><th>Subtotal</th><th></th></tr></thead>
          <tbody id="cart"></tbody>
        </table>
        <div class="small" style="text-align:right">Total: BS<span id="total">0.00</span></div>
        <button id="btnFacturar" class="btn btn-primary" onclick="vender()" disabled>Facturar</button>
      </div>
    </div>`;
  applyNavVisibility();
  loadCart();
  buscar();
  renderCart();
}

// --- Products ---
let prodSkip = 0; let prodLimit = 20; let prodTotal = 0; let lastQuery = '';
async function buscarProductos(dir){
  if(dir==='prev'){ prodSkip = Math.max(0, prodSkip - prodLimit); }
  if(dir==='next'){ prodSkip = prodSkip + prodLimit; }
  const q = document.getElementById('qProd').value || '';
  lastQuery = q;
  const tbody = document.getElementById('prodResults');
  const pageInfo = document.getElementById('prodPageInfo');
  const limit = prodLimit; const skip = prodSkip;
  if(tbody) tbody.innerHTML = `<tr><td colspan="7" class="small">Cargando...</td></tr>`;
  let items = []; prodTotal = 0;
  try{
    const res = await fetch(`${window.API_BASE}/api/products/?q=${encodeURIComponent(q)}&skip=${skip}&limit=${limit}`);
    items = await res.json();
    const cres = await fetch(`${window.API_BASE}/api/products/count?q=${encodeURIComponent(q)}`);
    const cdata = await cres.json(); prodTotal = cdata.total||0;
  }catch(_e){ if(tbody) tbody.innerHTML = `<tr><td colspan="7" class="small">Error</td></tr>`; return; }
  if(!tbody) return;
  tbody.innerHTML = '';
  items.forEach(p=>{
    const tr = document.createElement('tr');
    const adminBtns = role==='admin' ? `
      <button class=\"btn btn-secondary btn-sm\" onclick=\"openEditProduct(${p.id}, '${p.name.replace(/'/g,"\\'")}', ${p.price}, ${p.min_stock})\">Editar</button>
      <button class=\"btn btn-secondary btn-sm\" onclick=\"openAdjust(${p.id}, '${p.code.replace(/'/g,"\\'")}', '${p.name.replace(/'/g,"\\'")}')\">Ajuste</button>
      <label class=\"btn btn-secondary btn-sm\"><input type=\"file\" accept=\"image/*\" style=\"display:none\" onchange=\"uploadImage(${p.id}, this.files[0])\"/>Imagen</label>
    ` : '';
    const imgUrl = p.image_url ? `${window.API_BASE}${p.image_url}` : '';
    const img = p.image_url ? `<img src="${imgUrl}" alt="${p.name}" loading="lazy" decoding="async" style="width:36px;height:36px;object-fit:cover;border-radius:4px">` : '<span class="small">—</span>';
    tr.innerHTML = `
      <td>${p.code}</td>
      <td>${p.name}</td>
      <td>${p.stock}</td>
      <td>BS${Number(p.price).toFixed(2)}</td>
      <td>${img}</td>
      <td>
        <button class=\"btn btn-secondary btn-sm\" onclick=\"addToCart(${p.id}, '${p.name.replace(/'/g,"\\'")}', ${p.price}, '${(imgUrl||'').replace(/'/g,"\\'")}')\">Agregar</button>
        ${adminBtns}
      </td>`;
    tbody.appendChild(tr);
  });
  if(items.length===0){ tbody.innerHTML = `<tr><td colspan="7" class="small">Sin resultados</td></tr>`; }
  if(pageInfo){
    const start = prodTotal===0?0: (skip + 1);
    const end = skip + items.length;
    pageInfo.innerHTML = `Página ${Math.floor(skip/limit)+1} — Mostrando ${items.length>0? start+'-'+end : '0'} de ${prodTotal}
      <div style="float:right; display:flex; gap:6px">
        <button class="btn btn-secondary btn-sm" ${skip<=0?'disabled':''} onclick="buscarProductos('prev')">Anterior</button>
        <button class="btn btn-secondary btn-sm" ${items.length<limit?'disabled':''} onclick="buscarProductos('next')">Siguiente</button>
      </div>`;
  }
}

function renderProducts(){
  if(!requireAuth()) return;
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class=\"card\">
      <h3>Productos</h3>
      <div class=\"grid grid-3\" style=\"align-items:end\">
        <input id=\"qProd\" class=\"input\" placeholder=\"Nombre o código\" />
        <button class=\"btn btn-secondary\" onclick=\"(prodSkip=0,buscarProductos())\">Buscar</button>
        ${role==='admin' ? '<button class=\'btn btn-primary\' onclick=\'openNewProductModal()\'>Nuevo</button>' : ''}
      </div>
      <div style=\"max-height:420px; overflow:auto; margin-top:10px\">
        <table class=\"table\"><thead><tr><th>Código</th><th>Nombre</th><th>Stock</th><th>Precio</th><th>Img</th><th></th></tr></thead><tbody id=\"prodResults\"></tbody></table>
      </div>
      <div class=\"small\" id=\"prodPageInfo\"></div>
    </div>`;
  applyNavVisibility();
  buscarProductos();
}

// Admin helpers (modal-based)
function openEditProduct(id, name, price, min_stock){
  if(role!=='admin') return;
  openModal('Editar producto', `
    <div class="grid">
      <label>Nombre<input id="m_name" class="input" value="${name}"></label>
      <label>Precio<input id="m_price" type="number" class="input" value="${price}"></label>
      <label>Stock mínimo<input id="m_min" type="number" class="input" value="${min_stock||0}"></label>
      <div style="text-align:right"><button id="m_save" class="btn btn-primary">Guardar</button></div>
    </div>
  `, (wrap)=>{
    const save = wrap.querySelector('#m_save');
    save.addEventListener('click', async ()=>{
      save.disabled = true; save.textContent='Guardando...';
      const n = document.getElementById('m_name').value.trim();
      const p = document.getElementById('m_price').value;
      const m = document.getElementById('m_min').value;
      const url = `${window.API_BASE}/api/products/${id}?name=${encodeURIComponent(n)}&price=${encodeURIComponent(p)}&min_stock=${encodeURIComponent(m)}`;
      try{
        const res = await fetch(url, {method:'PUT', headers: getAuthHeaders()});
        if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
        showToast('Producto actualizado','success'); closeModal(); buscarProductos();
      }catch(e){ showToast('No se pudo actualizar','error'); save.disabled=false; save.textContent='Guardar'; }
    });
  });
}

function openNewProductModal(){
  if(role!=='admin') return;
  openModal('Nuevo producto', `
    <div class="grid">
      <label>Código<input id="n_code" class="input"></label>
      <label>Nombre<input id="n_name" class="input"></label>
      <label>Precio<input id="n_price" type="number" class="input" value="0"></label>
      <label>Stock mínimo<input id="n_min" type="number" class="input" value="0"></label>
      <div style="text-align:right"><button id="n_create" class="btn btn-primary">Crear</button></div>
    </div>
  `, (wrap)=>{
    const btn = wrap.querySelector('#n_create');
    btn.addEventListener('click', async ()=>{
      btn.disabled = true; btn.textContent='Creando...';
      const code = document.getElementById('n_code').value.trim();
      const name = document.getElementById('n_name').value.trim();
      const price = document.getElementById('n_price').value||'0';
      const min = document.getElementById('n_min').value||'0';
      if(!code || !name){ showToast('Código y nombre requeridos','warning'); btn.disabled=false; btn.textContent='Crear'; return; }
      const url = `${window.API_BASE}/api/products/?code=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}&price=${encodeURIComponent(price)}&min_stock=${encodeURIComponent(min)}`;
      try{
        const res = await fetch(url, {method:'POST', headers: getAuthHeaders()});
        if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
        showToast('Producto creado','success'); closeModal(); (prodSkip=0), buscarProductos();
      }catch(e){ showToast('No se pudo crear','error'); btn.disabled=false; btn.textContent='Crear'; }
    });
  });
}

function openAdjust(id, code, name){
  if(role!=='admin') return;
  openModal('Ajuste de inventario', `
    <div class="grid">
      <div class="small">${code} — ${name}</div>
      <label>Tipo<select id="a_type" class="select"><option value="IN">Entrada (IN)</option><option value="OUT">Salida (OUT)</option></select></label>
      <label>Cantidad<input id="a_qty" type="number" class="input" value="1" min="1"></label>
      <label>Nota<textarea id="a_note" class="input"></textarea></label>
      <div style="text-align:right"><button id="a_apply" class="btn btn-primary">Aplicar</button></div>
    </div>
  `, (wrap)=>{
    const btn = wrap.querySelector('#a_apply');
    btn.addEventListener('click', async ()=>{
      btn.disabled = true; btn.textContent='Aplicando...';
      const t = document.getElementById('a_type').value;
      const q = parseInt(document.getElementById('a_qty').value||'0',10);
      const note = document.getElementById('a_note').value||'';
      if(!(q>0)){ showToast('Cantidad inválida','warning'); btn.disabled=false; btn.textContent='Aplicar'; return; }
      const endpoint = (String(t).toUpperCase()==='OUT')? 'out' : 'in';
      const url = `${window.API_BASE}/api/inventory/${endpoint}?product_id=${id}&quantity=${q}&note=${encodeURIComponent(note)}`;
      try{
        const res = await fetch(url, {method:'POST', headers: getAuthHeaders()});
        if(!res.ok){ const tx=await res.text(); throw new Error(tx||'Error'); }
        showToast('Ajuste aplicado','success'); closeModal(); buscarProductos();
      }catch(e){ showToast('No se pudo ajustar','error'); btn.disabled=false; btn.textContent='Aplicar'; }
    });
  });
}

function uploadImage(id, file){
  if(role!=='admin' || !file) return;
  const fd = new FormData(); fd.append('file', file);
  fetch(`${window.API_BASE}/api/products/${id}/image`, {method:'POST', body: fd}).then(async res=>{
    if(!res.ok){ const t=await res.text(); showToast('No se pudo subir imagen: '+t,'error'); return; }
    showToast('Imagen actualizada','success'); buscarProductos();
  }).catch(()=> showToast('Error de red','error'));
}

// --- Sales ---
async function loadClientsForSales(){
  const sel = document.getElementById('clientSelect'); if(!sel) return;
  sel.innerHTML = '<option value="">Consumidor Final</option>';
  try{
    const res = await fetch(`${window.API_BASE}/api/clients/`);
    const items = await res.json();
    items.slice(0,50).forEach(c=>{
      const opt = document.createElement('option'); opt.value=c.id; opt.textContent = `${c.name}${c.document? ' - '+c.document:''}`; sel.appendChild(opt);
    });
  }catch(_e){}
}

let clientSearchTimeout;
async function debounceSearchClients(){
  if(clientSearchTimeout) clearTimeout(clientSearchTimeout);
  clientSearchTimeout = setTimeout(async ()=>{
    const input = document.getElementById('clientSearch'); const sel = document.getElementById('clientSelect');
    if(!input || !sel) return;
    const q = (input.value||'').trim();
    try{
      const res = await fetch(`${window.API_BASE}/api/clients/?q=${encodeURIComponent(q)}`);
      const items = await res.json();
      const keepFirst = sel.options[0];
      sel.innerHTML=''; sel.appendChild(keepFirst);
      items.slice(0,50).forEach(c=>{ const opt=document.createElement('option'); opt.value=c.id; opt.textContent=`${c.name}${c.document? ' - '+c.document:''}`; sel.appendChild(opt); });
    }catch(_e){}
  }, 300);
}

function renderSales(){
  if(!requireAuth()) return;
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="grid">
      <div class="card">
        <h3>Cliente</h3>
        <div class="grid grid-3" style="align-items:end">
          <input id="clientSearch" class="input" placeholder="Buscar cliente por nombre" />
          <select id="clientSelect" class="select"><option value="">Consumidor Final</option></select>
          <button class="btn btn-secondary" onclick="openCreateClientModal()">Crear cliente</button>
        </div>
      </div>
      <div class="card">
        <h3>Carrito</h3>
        <table class="table">
          <thead><tr><th>Prod</th><th>Cant</th><th>Precio</th><th>Subtotal</th><th></th></tr></thead>
          <tbody id="cart"></tbody>
        </table>
        <div class="small" style="text-align:right">Total: BS<span id="total">0.00</span></div>
        <button id="btnFacturar" class="btn btn-primary" onclick="venderSales()" disabled>Facturar</button>
      </div>
    </div>`;
  applyNavVisibility();
  loadClientsForSales();
  renderCart();
  const cs = document.getElementById('clientSearch');
  if(cs){ cs.addEventListener('input', ()=> debounceSearchClients()); }
}

function openCreateClientModal(){
  openModal('Nuevo cliente', `
    <div class="grid">
      <label>Nombre<input id="c_name" class="input" placeholder="Nombre"></label>
      <label>Documento<input id="c_doc" class="input" placeholder="Documento (opcional)"></label>
      <div style="text-align:right"><button id="c_create" class="btn btn-primary">Crear</button></div>
    </div>
  `, (wrap)=>{
    const btn = wrap.querySelector('#c_create');
    btn.addEventListener('click', async ()=>{
      btn.disabled = true; btn.textContent='Creando...';
      const name = (document.getElementById('c_name').value||'').trim();
      const doc = (document.getElementById('c_doc').value||'').trim();
      if(!name){ showToast('Nombre requerido','warning'); btn.disabled=false; btn.textContent='Crear'; return; }
      try{
        const res = await fetch(`${window.API_BASE}/api/clients/?name=${encodeURIComponent(name)}&document=${encodeURIComponent(doc)}`, {method:'POST'});
        if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
        showToast('Cliente creado','success'); closeModal(); loadClientsForSales();
      }catch(_e){ showToast('No se pudo crear','error'); btn.disabled=false; btn.textContent='Crear'; }
    });
  });
}

async function venderSales(){
  if(!requireAuth()) return;
  if(cart.length===0){ showToast('Carrito vacío','warning'); return; }
  const sel = document.getElementById('clientSelect'); const clientId = sel && sel.value ? parseInt(sel.value) : null;
  const btn = document.getElementById('btnFacturar'); if(btn){ btn.disabled=true; btn.textContent='Procesando...'; }
  // Open a blank tab synchronously to avoid popup blockers
  let printWin = null;
  try{ printWin = window.open('', '_blank'); }catch(_e){}
  try{
    const itemsParam = cart.map(i=>`${i.product_id}:${i.quantity}:${i.price}`).join(',');
    if(!itemsParam){ throw new Error('no_items'); }
    const base = `${window.API_BASE}/api/sales/quick.html?items=${encodeURIComponent(itemsParam)}`;
    const url = clientId ? `${base}&client_id=${encodeURIComponent(clientId)}` : base;
    try{
      if(printWin && !printWin.closed){ printWin.location.href = url; }
      else if(window.open(url, '_blank') == null){ window.location.href = url; }
    }catch(_e){ window.location.href = url; }
    showToast('Venta OK. Abriendo factura...','success');
    cart = []; renderCart();
  }catch(e){
    try{ console.error('Venta error', e); }catch(_ce){}
    const msg = (e && e.message) ? String(e.message).slice(0,180) : 'Error';
    showToast('No se pudo facturar: '+msg,'error');
    try{ if(printWin && !printWin.closed) printWin.close(); }catch(_e){}
  }
  if(btn){ btn.disabled=false; btn.textContent='Facturar'; }
}

// --- Cash ---
async function renderCash(){
  if(!requireAuth()) return;
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="grid">
      <div class="card">
        <h3>Caja</h3>
        <div id="cashStatus" class="small">Cargando...</div>
        <div class="grid grid-3" style="max-width:600px">
          <input id="openAmount" type="number" class="input" placeholder="Apertura" />
          <button class="btn btn-secondary" onclick="openCash()">Abrir</button>
          <button class="btn btn-secondary" onclick="openCloseCashModal()">Cerrar</button>
        </div>
        <div class="grid grid-3 small" id="cashSummary">
          <div>Base: BS<span id="sumOpening">...</span></div>
          <div>Ingresos: BS<span id="sumIn">...</span> | Ventas: BS<span id="sumSales">...</span> | Egresos: BS<span id="sumOut">...</span></div>
          <div>Esperado: BS<span id="sumExpected">...</span> | Conteo: BS<span id="sumClosing">-</span> | Dif: BS<span id="sumDiff">-</span></div>
        </div>
      </div>
    </div>`;
  applyNavVisibility();
  await loadCashStatus();
}

async function loadCashStatus(){
  const el = document.getElementById('cashStatus'); if(el) el.textContent = 'Cargando...';
  let data = {open:false};
  try{
    const res = await fetch(`${window.API_BASE}/api/cash/status`);
    data = await res.json();
  }catch(_e){ if(el) el.textContent = 'No se pudo cargar estado de caja'; return; }
  if(el){ el.textContent = data.open ? `Caja abierta (ID ${data.session_id}) | Monto: BS${data.amount.toFixed(2)}` : 'Caja cerrada'; }
  // summary
  try{
    const r = await fetch(`${window.API_BASE}/api/cash/summary`);
    const s = await r.json();
    const set = (id,val)=>{ const e=document.getElementById(id); if(e) e.textContent = (typeof val==='number')? val.toFixed(2): (val??'-'); };
    if(s && s.open){ set('sumOpening', s.opening_amount||0); set('sumIn', s.in||0); set('sumOut', s.out||0); set('sumSales', s.sales||0); set('sumExpected', s.expected||0); }
  }catch(_e){}
}

async function openCash(){
  const input = document.getElementById('openAmount');
  const amount = parseFloat((input && input.value||'0').replace(',','.'));
  if(Number.isNaN(amount) || amount<0){ showToast('Monto inválido','warning'); return; }
  try{
    const res = await fetch(`${window.API_BASE}/api/cash/open?opening_amount=${encodeURIComponent(amount)}`, {method:'POST'});
    if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
    showToast('Caja abierta','success'); loadCashStatus();
  }catch(_e){ showToast('No se pudo abrir','error'); }
}

function openCloseCashModal(){
  openModal('Cerrar caja', `
    <div class="grid">
      <label>Conteo real (opcional)<input id="cl_amount" type="number" class="input" placeholder="Ej: 100.00"></label>
      <div style="text-align:right; display:flex; gap:8px; justify-content:flex-end">
        <button class="btn btn-secondary" id="cl_cancel">Cancelar</button>
        <button class="btn btn-primary" id="cl_close">Cerrar</button>
      </div>
    </div>
  `, (wrap)=>{
    const btnClose = wrap.querySelector('#cl_close');
    const btnCancel = wrap.querySelector('#cl_cancel');
    btnCancel.addEventListener('click', closeModal);
    btnClose.addEventListener('click', async ()=>{
      btnClose.disabled = true; btnClose.textContent='Cerrando...';
      const raw = (document.getElementById('cl_amount').value||'').trim();
      const amount = parseFloat(raw||'');
      const url = (!Number.isNaN(amount)) ? `${window.API_BASE}/api/cash/close?closing_amount=${amount}` : `${window.API_BASE}/api/cash/close`;
      try{
        const res = await fetch(url, {method:'POST'});
        if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
        const data = await res.json();
        showToast(`Caja cerrada. Esperado BS${data.expected.toFixed(2)} | Dif BS${(data.closing_diff||0).toFixed(2)}`,'success');
        closeModal(); loadCashStatus();
      }catch(_e){ showToast('No se pudo cerrar','error'); btnClose.disabled=false; btnClose.textContent='Cerrar'; }
    });
  });
}

// --- History (objetos vendidos) ---
function renderHistory(){
  if(!requireAuth()) return;
  if(role !== 'admin'){ showToast('Solo admin','error'); window.location.hash = '#/home'; return; }
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="card">
      <h3>Objetos vendidos</h3>
      <div class="grid grid-3" style="max-width:700px">
        <input id="invStart" type="date" class="input" />
        <input id="invEnd" type="date" class="input" />
        <div class="grid">
          <button class="btn btn-secondary" onclick="loadSoldItems()">Ver</button>
          <button class="btn btn-secondary" onclick="setInvToday()">Hoy</button>
          <button class="btn btn-secondary" onclick="setInvYesterday()">Ayer</button>
          <button class="btn btn-secondary" onclick="setInvThisWeek()">Esta semana</button>
          <button class="btn btn-secondary" onclick="setInvThisMonth()">Este mes</button>
          <button class="btn btn-secondary" onclick="exportSoldCSV()">Exportar CSV</button>
        </div>
      </div>
      <div style="max-height:360px; overflow:auto">
        <table class="table">
          <thead><tr><th>Fecha</th><th>Código</th><th>Producto</th><th>Cant</th><th>Precio</th><th>Subtotal</th><th>Venta</th></tr></thead>
          <tbody id="soldTable"></tbody>
        </table>
      </div>
    </div>`;
  applyNavVisibility();
}

async function loadSoldItems(){
  const sEl = document.getElementById('invStart'); const eEl = document.getElementById('invEnd');
  if(!sEl||!eEl||!sEl.value||!eEl.value){ showToast('Selecciona rango','warning'); return; }
  const tbody = document.getElementById('soldTable'); tbody.innerHTML = `<tr><td colspan="7" class="small">Cargando...</td></tr>`;
  try{
    const res = await fetch(`${window.API_BASE}/api/history/sale-items?start_date=${sEl.value}&end_date=${eEl.value}`, {headers: getAuthHeaders()});
    const rows = await res.json();
    tbody.innerHTML = '';
    rows.forEach(r=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${new Date(r.created_at).toLocaleString()}</td><td>${r.product_code||r.product_id}</td><td>${r.product_name||''}</td><td>${r.quantity}</td><td>BS${Number(r.price).toFixed(2)}</td><td>BS${Number(r.subtotal).toFixed(2)}</td><td>#${r.sale_id}</td>`;
      tbody.appendChild(tr);
    });
    if(rows.length===0){ tbody.innerHTML = `<tr><td colspan="7" class="small">Sin resultados</td></tr>`; }
  }catch(_e){ tbody.innerHTML = `<tr><td colspan="7" class="small">Error</td></tr>`; }
}

function setInvToday(){ const d=new Date().toISOString().slice(0,10); const s=document.getElementById('invStart'); const e=document.getElementById('invEnd'); if(s&&e){ s.value=d; e.value=d; loadSoldItems(); } }
function setInvYesterday(){ const y=new Date(); y.setDate(y.getDate()-1); const d=y.toISOString().slice(0,10); const s=document.getElementById('invStart'); const e=document.getElementById('invEnd'); if(s&&e){ s.value=d; e.value=d; loadSoldItems(); } }
function setInvThisWeek(){ const now=new Date(); const day=now.getDay(); const diff= day===0?6:day-1; const start=new Date(now); start.setDate(now.getDate()-diff); const end=new Date(start); end.setDate(start.getDate()+6); const s=document.getElementById('invStart'); const e=document.getElementById('invEnd'); if(s&&e){ s.value=start.toISOString().slice(0,10); e.value=end.toISOString().slice(0,10); loadSoldItems(); } }
function setInvThisMonth(){ const now=new Date(); const y=now.getFullYear(); const m=now.getMonth(); const start=new Date(y,m,1); const end=new Date(y,m+1,0); const s=document.getElementById('invStart'); const e=document.getElementById('invEnd'); if(s&&e){ s.value=start.toISOString().slice(0,10); e.value=end.toISOString().slice(0,10); loadSoldItems(); } }
function exportSoldCSV(){ const s=document.getElementById('invStart'); const e=document.getElementById('invEnd'); if(!s||!e||!s.value||!e.value){ showToast('Selecciona rango','warning'); return; } window.open(`${window.API_BASE}/api/history/sale-items.csv?start_date=${encodeURIComponent(s.value)}&end_date=${encodeURIComponent(e.value)}`,'_blank'); }

// --- Clients ---
async function renderClients(){
  if(!requireAuth()) return;
  if(role !== 'admin'){ showToast('Solo admin','error'); window.location.hash = '#/home'; return; }
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="card">
      <h3>Clientes</h3>
      <div class="grid grid-3" style="max-width:700px">
        <input id="clientName" class="input" placeholder="Nombre" />
        <input id="clientDoc" class="input" placeholder="Documento (opcional)" />
        <button class="btn btn-primary" onclick="createClientDesign()">Crear</button>
      </div>
      <div style="max-height:360px; overflow:auto; margin-top:12px">
        <table class="table"><thead><tr><th>Nombre</th><th>Documento</th></tr></thead><tbody id="clientsTable"></tbody></table>
      </div>
    </div>`;
  applyNavVisibility();
  await loadClientsDesign();
}

async function loadClientsDesign(){
  const tbody = document.getElementById('clientsTable'); if(!tbody) return;
  tbody.innerHTML = `<tr><td colspan="2" class="small">Cargando...</td></tr>`;
  try{
    const res = await fetch(`${window.API_BASE}/api/clients/`);
    const items = await res.json();
    tbody.innerHTML = '';
    items.forEach(c=>{ const tr=document.createElement('tr'); tr.innerHTML = `<td>${c.name}</td><td>${c.document||''}</td>`; tbody.appendChild(tr); });
    if(items.length===0){ tbody.innerHTML = `<tr><td colspan="2" class="small">Sin resultados</td></tr>`; }
  }catch(_e){ tbody.innerHTML = `<tr><td colspan="2" class="small">Error</td></tr>`; }
}

async function createClientDesign(){
  const nameEl = document.getElementById('clientName'); const docEl=document.getElementById('clientDoc');
  const name = (nameEl.value||'').trim(); const doc = (docEl.value||'').trim(); if(!name){ showToast('Nombre requerido','warning'); return; }
  try{
    const res = await fetch(`${window.API_BASE}/api/clients/?name=${encodeURIComponent(name)}&document=${encodeURIComponent(doc)}`, {method:'POST'});
    if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
    showToast('Cliente creado','success'); nameEl.value=''; docEl.value=''; loadClientsDesign();
  }catch(_e){ showToast('No se pudo crear','error'); }
}

// --- Users (admin) ---
async function renderUsers(){
  if(!requireAuth()) return; if(role !== 'admin'){ showToast('Solo admin','error'); window.location.hash = '#/home'; return; }
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="card">
      <h3>Usuarios</h3>
      <div class="grid grid-3" style="max-width:700px">
        <input id="newUserName" class="input" placeholder="Usuario" />
        <input id="newUserPass" type="password" class="input" placeholder="Contraseña" />
        <select id="newUserRole" class="select"><option value="cajero">cajero</option><option value="admin">admin</option></select>
      </div>
      <div style="margin-top:8px"><button class="btn btn-primary" onclick="createUserDesign()">Crear</button></div>
      <div style="max-height:360px; overflow:auto; margin-top:12px">
        <table class="table"><thead><tr><th>ID</th><th>Usuario</th><th>Rol</th></tr></thead><tbody id="usersTable"></tbody></table>
      </div>
    </div>`;
  applyNavVisibility();
  await loadUsersDesign();
}

async function loadUsersDesign(){
  const tbody = document.getElementById('usersTable'); if(!tbody) return; tbody.innerHTML = `<tr><td colspan="3" class="small">Cargando...</td></tr>`;
  try{
    const res = await fetch(`${window.API_BASE}/api/auth/users`, {headers: getAuthHeaders()});
    if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
    const users = await res.json();
    tbody.innerHTML = '';
    users.forEach(u=>{
      const tr = document.createElement('tr'); tr.innerHTML = `<td>${u.id}</td><td>${u.username}</td><td><select class="select" data-id="${u.id}"><option value="admin" ${u.role==='admin'?'selected':''}>admin</option><option value="cajero" ${u.role==='cajero'?'selected':''}>cajero</option></select></td>`; tbody.appendChild(tr);
      const sel = tr.querySelector('select'); sel.addEventListener('change', ()=> updateUserRoleDesign(u.id, sel.value));
    });
    if(users.length===0){ tbody.innerHTML = `<tr><td colspan="3" class="small">Sin usuarios</td></tr>`; }
  }catch(_e){ tbody.innerHTML = `<tr><td colspan="3" class="small">Error</td></tr>`; }
}

async function createUserDesign(){
  const n=document.getElementById('newUserName'); const p=document.getElementById('newUserPass'); const r=document.getElementById('newUserRole');
  const u=(n.value||'').trim(); const pw=p.value||''; const roleVal=r.value||'cajero'; if(!u||!pw){ showToast('Usuario y contraseña requeridos','warning'); return; }
  try{
    const res = await fetch(`${window.API_BASE}/api/auth/users?username=${encodeURIComponent(u)}&password=${encodeURIComponent(pw)}&role=${encodeURIComponent(roleVal)}`, {method:'POST', headers: getAuthHeaders()});
    if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
    showToast('Usuario creado','success'); n.value=''; p.value=''; r.value='cajero'; loadUsersDesign();
  }catch(_e){ showToast('No se pudo crear','error'); }
}

async function updateUserRoleDesign(id, roleVal){
  try{
    const res = await fetch(`${window.API_BASE}/api/auth/users/${id}/role?role=${encodeURIComponent(roleVal)}`, {method:'PUT', headers: getAuthHeaders()});
    if(!res.ok){ const t=await res.text(); throw new Error(t||'Error'); }
    showToast('Rol actualizado','success');
  }catch(_e){ showToast('No se pudo actualizar rol','error'); loadUsersDesign(); }
}

// Router
function router(){
  setRoleFromToken();
  applyNavVisibility();
  const h = window.location.hash || '#/login';
  if(h.startsWith('#/home')) return renderHome();
  if(h.startsWith('#/products')) return renderProducts();
  if(h.startsWith('#/sales')) return renderSales();
  if(h.startsWith('#/cash')) return renderCash();
  if(h.startsWith('#/history')) return renderHistory();
  if(h.startsWith('#/clients')) return renderClients();
  if(h.startsWith('#/users')) return renderUsers();
  if(h.startsWith('#/login')) return renderLogin();
  return renderLogin();
}

window.addEventListener('hashchange', router);
document.addEventListener('DOMContentLoaded', ()=>{ router(); });
