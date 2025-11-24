from fastapi import FastAPI, APIRouter, HTTPException, status, Form, UploadFile, File, Response, Body
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from starlette.staticfiles import StaticFiles
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List
import uuid
from datetime import datetime, timezone, timedelta


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection (optional for design mode)
mongo_url = os.getenv('MONGO_URL')
db_name = os.getenv('DB_NAME')
client = AsyncIOMotorClient(mongo_url) if mongo_url else None
db = client[db_name] if client and db_name else None

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class StatusCheck(BaseModel):
    model_config = ConfigDict(extra="ignore")  # Ignore MongoDB's _id field
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class StatusCheckCreate(BaseModel):
    client_name: str

# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Hello World"}

# Health check endpoint
@api_router.get("/health")
async def health():
    return {"status": "ok", "time": datetime.now(timezone.utc).isoformat()}

# Minimal auth/login endpoint for frontend design
class LoginResponse(BaseModel):
    access_token: str
    role: str = "admin"

@api_router.post("/auth/login", response_model=LoginResponse)
async def auth_login(username: str = Form(...), password: str = Form(...), grant_type: str | None = Form(default=None)):
    # Try to find user in memory store and validate with bcrypt
    try:
        import bcrypt  # lazy import to avoid issues if not installed
    except Exception:
        bcrypt = None
    for u in USERS:
        if u.username == username:
            if getattr(u, "password_hash", None) and bcrypt:
                try:
                    if bcrypt.checkpw(password.encode("utf-8"), u.password_hash.encode("utf-8")):
                        return LoginResponse(access_token="dev", role=u.role)
                except Exception:
                    pass
            # fallback for initial admin without hash
            if username == "admin" and password == "admin":
                return LoginResponse(access_token="dev", role=u.role)
            break
    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_credentials")

# In-memory users store for design environment
class User(BaseModel):
    id: int
    username: str
    role: str
    password_hash: str | None = None

USERS: List[User] = [User(id=1, username="admin", role="admin", password_hash=None)]
_USER_ID_SEQ = 2

@api_router.get("/auth/users", response_model=List[User])
async def list_users():
    return USERS

@api_router.post("/auth/users")
async def create_user(username: str, password: str, role: str = "cajero"):
    global _USER_ID_SEQ
    # Password is ignored in design mock; in real impl, hash and store
    if any(u.username == username for u in USERS):
        raise HTTPException(status_code=400, detail="username_exists")
    try:
        import bcrypt
        pw_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    except Exception:
        pw_hash = None
    user = User(id=_USER_ID_SEQ, username=username, role=role, password_hash=pw_hash)
    USERS.append(user)
    _USER_ID_SEQ += 1
    return {"status": "ok", "id": user.id}

@api_router.put("/auth/users/{user_id}/role")
async def update_user_role(user_id: int, role: str):
    for u in USERS:
        if u.id == user_id:
            u.role = role
            return {"status": "ok"}
    raise HTTPException(status_code=404, detail="user_not_found")

# In-memory products for design environment
class Product(BaseModel):
    id: int
    code: str
    name: str
    price: float
    stock: int = 0
    min_stock: int = 0
    image_url: str | None = None

PRODUCTS: List[Product] = []
_PRODUCT_ID_SEQ = 1

def _search_products(q: str | None):
    if not q:
        return PRODUCTS
    ql = q.lower()
    return [p for p in PRODUCTS if ql in p.name.lower() or ql in p.code.lower()]

@api_router.get("/products/")
async def list_products(q: str | None = None, skip: int = 0, limit: int = 20):
    items = _search_products(q)
    return [p.model_dump() for p in items[skip: skip+limit]]

@api_router.get("/products/count")
async def count_products(q: str | None = None):
    items = _search_products(q)
    return {"total": len(items)}

@api_router.post("/products/")
async def create_product(code: str, name: str, price: float = 0.0, min_stock: int = 0):
    global _PRODUCT_ID_SEQ
    if any(p.code == code for p in PRODUCTS):
        raise HTTPException(status_code=400, detail="code_exists")
    p = Product(id=_PRODUCT_ID_SEQ, code=code, name=name, price=float(price), min_stock=int(min_stock), stock=0)
    PRODUCTS.append(p)
    _PRODUCT_ID_SEQ += 1
    return p

@api_router.put("/products/{prod_id}")
async def update_product(prod_id: int, name: str, price: float, min_stock: int = 0):
    for p in PRODUCTS:
        if p.id == prod_id:
            p.name = name
            p.price = float(price)
            p.min_stock = int(min_stock)
            return {"status": "ok"}
    raise HTTPException(status_code=404, detail="product_not_found")

@api_router.post("/inventory/in")
async def inventory_in(product_id: int, quantity: int, note: str = ""):
    if quantity <= 0:
        raise HTTPException(status_code=400, detail="invalid_quantity")
    for p in PRODUCTS:
        if p.id == product_id:
            p.stock += int(quantity)
            return {"status": "ok", "stock": p.stock}
    raise HTTPException(status_code=404, detail="product_not_found")

@api_router.post("/inventory/out")
async def inventory_out(product_id: int, quantity: int, note: str = ""):
    if quantity <= 0:
        raise HTTPException(status_code=400, detail="invalid_quantity")
    for p in PRODUCTS:
        if p.id == product_id:
            if p.stock - int(quantity) < 0:
                raise HTTPException(status_code=400, detail="insufficient_stock")
            p.stock -= int(quantity)
            return {"status": "ok", "stock": p.stock}
    raise HTTPException(status_code=404, detail="product_not_found")

@api_router.post("/products/{prod_id}/image")
async def upload_product_image(prod_id: int, file: UploadFile = File(...)):
    # Guardamos el archivo en frontend/static/images en modo diseño
    for p in PRODUCTS:
        if p.id == prod_id:
            # Validate content type and file size (max ~5MB)
            allowed = {"image/png", "image/jpeg", "image/jpg", "image/webp"}
            ctype = (file.content_type or "").lower()
            if ctype not in allowed:
                raise HTTPException(status_code=400, detail="unsupported_image_type")
            # Determine images directory under frontend/static/images
            images_dir = (ROOT_DIR.parent / 'frontend' / 'static' / 'images')
            try:
                images_dir.mkdir(parents=True, exist_ok=True)
            except Exception:
                pass
            # Use original extension if present; fallback to .png
            name = file.filename or f"{p.code}.png"
            ext = (name.split('.')[-1] if '.' in name else 'png').lower()
            safe_name = f"{p.code}.{ext}"
            out_path = images_dir / safe_name
            # Save file bytes
            try:
                data = await file.read()
                if not data or len(data) > 5 * 1024 * 1024:
                    raise HTTPException(status_code=400, detail="image_too_large")
                with open(out_path, 'wb') as f:
                    f.write(data)
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"image_save_failed: {e}")
            # Image URL relative to static root
            p.image_url = f"/images/{safe_name}"
            return {"status": "ok", "image_url": p.image_url}
    raise HTTPException(status_code=404, detail="product_not_found")

# --- Cash register (Caja) mock ---
class CashStatus(BaseModel):
    open: bool = False
    session_id: int | None = None
    amount: float = 0.0

CASH = {
    "open": False,
    "session_id": None,
    "opening_amount": 0.0,
    "in": 0.0,
    "out": 0.0,
    "sales": 0.0,
}
_CASH_SESSION_SEQ = 1

@api_router.get("/cash/status")
async def cash_status():
    if not CASH["open"]:
        return {"open": False}
    return {"open": True, "session_id": CASH["session_id"], "amount": float(CASH["opening_amount"])}

@api_router.get("/cash/summary")
async def cash_summary():
    if not CASH["open"]:
        return {"open": False}
    expected = float(CASH["opening_amount"]) + float(CASH["in"]) + float(CASH["sales"]) - float(CASH["out"]) 
    return {
        "open": True,
        "opening_amount": float(CASH["opening_amount"]),
        "in": float(CASH["in"]),
        "out": float(CASH["out"]),
        "sales": float(CASH["sales"]),
        "expected": expected,
    }

@api_router.post("/cash/open")
async def cash_open(opening_amount: float = 0.0):
    global _CASH_SESSION_SEQ
    if CASH["open"]:
        raise HTTPException(status_code=400, detail="already_open")
    CASH.update({
        "open": True,
        "session_id": _CASH_SESSION_SEQ,
        "opening_amount": float(opening_amount),
        "in": 0.0,
        "out": 0.0,
        "sales": 0.0,
    })
    _CASH_SESSION_SEQ += 1
    return {"status": "ok", "session_id": CASH["session_id"]}

@api_router.post("/cash/close")
async def cash_close(closing_amount: float | None = None):
    if not CASH["open"]:
        raise HTTPException(status_code=400, detail="not_open")
    expected = float(CASH["opening_amount"]) + float(CASH["in"]) + float(CASH["sales"]) - float(CASH["out"]) 
    diff = None if closing_amount is None else float(closing_amount) - expected
    CASH.update({
        "open": False,
        "session_id": None,
        "opening_amount": 0.0,
        "in": 0.0,
        "out": 0.0,
        "sales": 0.0,
    })
    return {"status": "ok", "expected": expected, "closing_diff": diff}

# --- Sales mock ---
class SaleItem(BaseModel):
    product_id: int
    quantity: int
    price: float
    subtotal: float
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    sale_id: int
    product_code: str | None = None
    product_name: str | None = None

SALES_ITEMS: List[SaleItem] = []
_SALE_ID_SEQ = 1

class SaleItemIn(BaseModel):
    product_id: int
    quantity: int
    price: float

class SaleCreate(BaseModel):
    items: List[SaleItemIn]
    client_id: int | None = None

@api_router.post("/sales/")
async def create_sale(body: dict | list = Body(...), client_id: int | None = None):
    global _SALE_ID_SEQ
    # Accept both shapes: [{...}] or {items:[...], client_id}
    if isinstance(body, list):
        raw_items = body
    elif isinstance(body, dict):
        client_id = body.get("client_id", client_id)
        raw_items = body.get("items")
    else:
        raw_items = None
    if not raw_items:
        raise HTTPException(status_code=400, detail="no_items")
    total = 0.0
    for it in raw_items:
        # it may be dict already
        pid = int(it.get("product_id") if isinstance(it, dict) else it.product_id)
        qty = int((it.get("quantity") if isinstance(it, dict) else it.quantity) or 0)
        price = float((it.get("price") if isinstance(it, dict) else it.price) or 0.0)
        if qty <= 0:
            raise HTTPException(status_code=400, detail="invalid_quantity")
        prod = next((p for p in PRODUCTS if p.id == pid), None)
        if not prod:
            raise HTTPException(status_code=404, detail="product_not_found")
        if prod.stock - qty < 0:
            raise HTTPException(status_code=400, detail="insufficient_stock")
        prod.stock -= qty
        sub = qty * price
        total += sub
        SALES_ITEMS.append(SaleItem(product_id=pid, quantity=qty, price=price, subtotal=sub, sale_id=_SALE_ID_SEQ, product_code=prod.code, product_name=prod.name))
    if CASH["open"]:
        CASH["sales"] = float(CASH.get("sales", 0.0)) + float(total)
    sale_id = _SALE_ID_SEQ
    _SALE_ID_SEQ += 1
    return {"status": "ok", "total": float(total), "sale_id": sale_id}

@api_router.get("/sales/{sale_id}/invoice.pdf")
async def sale_invoice_pdf(sale_id: int):
    # Build PDF in-memory using reportlab
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.pdfgen import canvas
        from io import BytesIO
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"pdf_generation_not_available: {e}")

    items = [si for si in SALES_ITEMS if si.sale_id == sale_id]
    if not items:
        raise HTTPException(status_code=404, detail="sale_not_found")

    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter
    y = height - 50
    c.setFont("Helvetica-Bold", 14)
    c.drawString(50, y, f"Factura Venta #{sale_id}")
    y -= 20
    c.setFont("Helvetica", 10)
    c.drawString(50, y, datetime.now().strftime("%Y-%m-%d %H:%M"))
    y -= 30
    c.setFont("Helvetica-Bold", 10)
    c.drawString(50, y, "Código")
    c.drawString(150, y, "Producto")
    c.drawString(330, y, "Cant")
    c.drawString(380, y, "Precio")
    c.drawString(450, y, "Subtotal")
    y -= 15
    c.setFont("Helvetica", 10)
    total = 0.0
    for it in items:
        if y < 60:
            c.showPage(); y = height - 50
        total += float(it.subtotal)
        c.drawString(50, y, (it.product_code or str(it.product_id))[:14])
        c.drawString(150, y, (it.product_name or "")[:30])
        c.drawRightString(360, y, str(it.quantity))
        c.drawRightString(430, y, f"{it.price:.2f}")
        c.drawRightString(520, y, f"{it.subtotal:.2f}")
        y -= 14
    y -= 10
    c.setFont("Helvetica-Bold", 12)
    c.drawRightString(520, y, f"TOTAL: {total:.2f}")
    c.showPage(); c.save()
    pdf = buf.getvalue(); buf.close()
    headers = {"Content-Disposition": f"inline; filename=invoice-{sale_id}.pdf"}
    return Response(content=pdf, media_type="application/pdf", headers=headers)

@api_router.get("/sales/{sale_id}/invoice.html")
async def sale_invoice_html(sale_id: int):
    items = [si for si in SALES_ITEMS if si.sale_id == sale_id]
    if not items:
        raise HTTPException(status_code=404, detail="sale_not_found")
    total = sum(float(it.subtotal) for it in items)
    rows = []
    for it in items:
        code = (it.product_code or str(it.product_id))
        name = (it.product_name or "")
        rows.append(f"<tr><td>{code}</td><td>{name}</td><td style='text-align:right'>{it.quantity}</td><td style='text-align:right'>{it.price:.2f}</td><td style='text-align:right'>{it.subtotal:.2f}</td></tr>")
    html = f"""
    <!doctype html>
    <html lang=\"es\">
    <head>
      <meta charset=\"utf-8\"> 
      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> 
      <title>Factura #{sale_id}</title>
      <style>
        body {{ font-family: Arial, sans-serif; margin: 20px; }}
        h2 {{ margin: 0 0 10px 0; }}
        .meta {{ color:#555; font-size: 12px; margin-bottom: 16px; }}
        table {{ width:100%; border-collapse: collapse; }}
        th, td {{ border: 1px solid #ddd; padding: 6px; font-size: 12px; }}
        th {{ background:#f5f5f5; text-align:left; }}
        .total {{ text-align: right; font-weight: bold; padding-top: 8px; }}
        @media print {{ button#printBtn {{ display: none; }} }}
      </style>
    </head>
    <body>
      <h2>Factura Venta #{sale_id}</h2>
      <div class=\"meta\">{datetime.now().strftime('%Y-%m-%d %H:%M')}</div>
      <table>
        <thead>
          <tr><th>Código</th><th>Producto</th><th style='text-align:right'>Cant</th><th style='text-align:right'>Precio</th><th style='text-align:right'>Subtotal</th></tr>
        </thead>
        <tbody>
          {''.join(rows)}
        </tbody>
      </table>
      <div class=\"total\">TOTAL: {total:.2f}</div>
      <button id=\"printBtn\" onclick=\"window.print()\">Imprimir</button>
      <script>setTimeout(function(){{ try{{ window.print(); }}catch(e){{}} }}, 350);</script>
    </body>
    </html>
    """
    return Response(content=html, media_type="text/html; charset=utf-8")

@api_router.get("/sales/quick.html")
async def sale_quick_html(items: str, client_id: int | None = None):
    # items format: pid:qty:price,pid:qty:price
    global _SALE_ID_SEQ
    if not items:
        raise HTTPException(status_code=400, detail="no_items")
    parsed = []
    try:
        for part in items.split(','):
            part = part.strip()
            if not part:
                continue
            pid_s, qty_s, price_s = part.split(':')
            parsed.append({
                'product_id': int(pid_s),
                'quantity': int(qty_s),
                'price': float(price_s),
            })
    except Exception:
        raise HTTPException(status_code=400, detail="bad_items_format")
    if not parsed:
        raise HTTPException(status_code=400, detail="no_items")
    sale_id = _SALE_ID_SEQ
    total = 0.0
    rows = []
    # Validate and apply stock movements
    for it in parsed:
        qty = it['quantity']
        price = it['price']
        prod = next((p for p in PRODUCTS if p.id == it['product_id']), None)
        if not prod:
            raise HTTPException(status_code=404, detail="product_not_found")
        if qty <= 0:
            raise HTTPException(status_code=400, detail="invalid_quantity")
        if prod.stock - qty < 0:
            raise HTTPException(status_code=400, detail="insufficient_stock")
        prod.stock -= qty
        sub = qty * price
        total += sub
        SALES_ITEMS.append(SaleItem(product_id=prod.id, quantity=qty, price=price, subtotal=sub, sale_id=sale_id, product_code=prod.code, product_name=prod.name))
        rows.append((prod.code, prod.name, qty, price, sub))
    if CASH["open"]:
        CASH["sales"] = float(CASH.get("sales", 0.0)) + float(total)
    _SALE_ID_SEQ += 1
    # Build HTML (same style as invoice.html)
    lines = []
    for code,name,qty,price,sub in rows:
        lines.append(f"<tr><td>{code}</td><td>{name}</td><td style='text-align:right'>{qty}</td><td style='text-align:right'>{price:.2f}</td><td style='text-align:right'>{sub:.2f}</td></tr>")
    html = f"""
    <!doctype html>
    <html lang=\"es\">
    <head>
      <meta charset=\"utf-8\"> 
      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> 
      <title>Factura #{sale_id}</title>
      <style>
        body {{ font-family: Arial, sans-serif; margin: 20px; }}
        h2 {{ margin: 0 0 10px 0; }}
        .meta {{ color:#555; font-size: 12px; margin-bottom: 16px; }}
        table {{ width:100%; border-collapse: collapse; }}
        th, td {{ border: 1px solid #ddd; padding: 6px; font-size: 12px; }}
        th {{ background:#f5f5f5; text-align:left; }}
        .total {{ text-align: right; font-weight: bold; padding-top: 8px; }}
        @media print {{ button#printBtn {{ display: none; }} }}
      </style>
    </head>
    <body>
      <h2>Factura Venta #{sale_id}</h2>
      <div class=\"meta\">{datetime.now().strftime('%Y-%m-%d %H:%M')}</div>
      <table>
        <thead>
          <tr><th>Código</th><th>Producto</th><th style='text-align:right'>Cant</th><th style='text-align:right'>Precio</th><th style='text-align:right'>Subtotal</th></tr>
        </thead>
        <tbody>
          {''.join(lines)}
        </tbody>
      </table>
      <div class=\"total\">TOTAL: {total:.2f}</div>
      <button id=\"printBtn\" onclick=\"window.print()\">Imprimir</button>
      <script>setTimeout(function(){{ try{{ window.print(); }}catch(e){{}} }}, 350);</script>
    </body>
    </html>
    """
    return Response(content=html, media_type="text/html; charset=utf-8")

# --- Clients mock ---
class Client(BaseModel):
    id: int
    name: str
    document: str | None = None

CLIENTS: List[Client] = []
_CLIENT_ID_SEQ = 1

@api_router.get("/clients/")
async def list_clients(q: str | None = None):
    if not q:
        return [c.model_dump() for c in CLIENTS]
    ql = q.lower()
    return [c.model_dump() for c in CLIENTS if ql in c.name.lower() or (c.document or '').lower().find(ql) >= 0]

@api_router.post("/clients/")
async def create_client(name: str, document: str | None = None):
    global _CLIENT_ID_SEQ
    c = Client(id=_CLIENT_ID_SEQ, name=name, document=document or None)
    CLIENTS.append(c)
    _CLIENT_ID_SEQ += 1
    return {"status": "ok", "id": c.id}

# --- History mock ---
@api_router.get("/history/sale-items")
async def history_sale_items(start_date: str, end_date: str):
    try:
        s = datetime.fromisoformat(start_date)
        e = datetime.fromisoformat(end_date) + timedelta(days=1)
    except Exception:
        return []
    rows = [si.model_dump() for si in SALES_ITEMS if s <= si.created_at <= e]
    return rows

@api_router.get("/history/sale-items.csv")
async def history_sale_items_csv(start_date: str, end_date: str):
    try:
        s = datetime.fromisoformat(start_date)
        e = datetime.fromisoformat(end_date) + timedelta(days=1)
    except Exception:
        return Response(content="", media_type="text/csv")
    rows = [si for si in SALES_ITEMS if s <= si.created_at <= e]
    lines = ["fecha,codigo,producto,cantidad,precio,subtotal,venta"]
    for r in rows:
        lines.append(f"{r.created_at.isoformat()},{r.product_code or ''},{r.product_name or ''},{r.quantity},{r.price:.2f},{r.subtotal:.2f},{r.sale_id}")
    csv = "\n".join(lines)
    return Response(content=csv, media_type="text/csv")

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.model_dump()
    status_obj = StatusCheck(**status_dict)
    # If no DB configured, return without persisting (design mode)
    if not db:
        return status_obj
    # Convert to dict and serialize datetime to ISO string for MongoDB
    doc = status_obj.model_dump()
    doc['timestamp'] = doc['timestamp'].isoformat()
    _ = await db.status_checks.insert_one(doc)
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    if not db:
        return []
    # Exclude MongoDB's _id field from the query results
    status_checks = await db.status_checks.find({}, {"_id": 0}).to_list(1000)
    # Convert ISO string timestamps back to datetime objects
    for check in status_checks:
        if isinstance(check['timestamp'], str):
            check['timestamp'] = datetime.fromisoformat(check['timestamp'])
    return status_checks

# Minimal alerts endpoint used by the login view in the design frontend
@api_router.get("/alerts/low-stock")
async def alerts_low_stock(limit: int = 20):
    # Return products whose stock is at or below the configured minimum stock
    items = [p for p in PRODUCTS if int(p.min_stock or 0) >= 0 and int(p.stock) <= int(p.min_stock or 0)]
    # Sort by severity (most negative difference first)
    items.sort(key=lambda p: (int(p.stock) - int(p.min_stock or 0)))
    # Shape expected by frontend
    return [
        {
            "id": p.id,
            "code": p.code,
            "name": p.name,
            "stock": int(p.stock),
            "min_stock": int(p.min_stock or 0),
        }
        for p in items[: max(1, int(limit))]
    ]

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve product images saved under frontend/static/images at /images
images_path = (ROOT_DIR.parent / 'frontend' / 'static' / 'images')
try:
    images_path.mkdir(parents=True, exist_ok=True)
except Exception:
    pass
app.mount("/images", StaticFiles(directory=str(images_path)), name="images")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    try:
        if client:
            client.close()
    except Exception:
        pass