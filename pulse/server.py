import asyncio
import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import closing, contextmanager, suppress
from pathlib import Path
from urllib.request import Request, urlopen

import uvicorn
from fastapi import FastAPI, Header, HTTPException, Request as HTTPRequest, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

root = Path(__file__).parent
db_path = Path(os.getenv("PULSE_DB", str(root / "pulse.sqlite3")))
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
frontend = os.getenv("FRONTEND_ORIGIN", "").rstrip("/")
if frontend:
    app.add_middleware(CORSMiddleware, allow_origins=[frontend], allow_methods=["POST", "GET"],
                       allow_headers=["Authorization", "Content-Type"])

activities = ["Coding", "Studying", "Browsing", "Designing", "Meeting", "Gaming", "Other", "Away"]
listeners = {}
max_profiles = int(os.getenv("PULSE_MAX_PROFILES", "1000"))
signup_times = {}
ai_times = {}

def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()

@contextmanager
def database():
    with closing(sqlite3.connect(db_path, timeout=5)) as conn:
        conn.row_factory = sqlite3.Row
        with conn:
            yield conn

def init_db():
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with database() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("""CREATE TABLE IF NOT EXISTS profiles (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, key_hash TEXT UNIQUE NOT NULL,
            records TEXT NOT NULL DEFAULT '[]', expires REAL NOT NULL DEFAULT 0,
            manual INTEGER NOT NULL DEFAULT 0
        )""")
        # Optional backward compatibility for existing deployments with PULSE_KEY.
        legacy = os.getenv("PULSE_KEY")
        if legacy:
            conn.execute("""INSERT INTO profiles(id,name,key_hash) VALUES('shahan','Shahan',?)
                ON CONFLICT(id) DO UPDATE SET key_hash=excluded.key_hash""", (digest(legacy),))

init_db()

class ProfileInput(BaseModel):
    name: str = Field(min_length=1, max_length=40)

@app.post("/profiles", status_code=201)
async def create_profile(data: ProfileInput, request: HTTPRequest):
    name = " ".join(data.name.split())
    if not name or not name.isprintable():
        raise HTTPException(422, "Enter a display name of 1-40 characters")
    # Best-effort per-client limit plus a total capacity limit for this small public demo.
    now = time.monotonic()
    for ip, stamps in list(signup_times.items()):
        recent = [t for t in stamps if now-t < 60]
        if recent:
            signup_times[ip] = recent
        else:
            del signup_times[ip]
    ip = request.client.host if request.client else "unknown"
    if len(signup_times.get(ip, [])) >= 5:
        raise HTTPException(429, "Too many profiles created. Try again in a minute.")
    public_id = secrets.token_urlsafe(12)
    token = "pulse_" + secrets.token_urlsafe(32)
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if conn.execute("SELECT COUNT(*) FROM profiles").fetchone()[0] >= max_profiles:
            raise HTTPException(503, "Profile capacity reached")
        conn.execute("INSERT INTO profiles(id,name,key_hash) VALUES(?,?,?)", (public_id, name, digest(token)))
    signup_times.setdefault(ip, []).append(now)
    return JSONResponse({"id": public_id, "name": name, "key": token}, status_code=201,
                        headers={"Cache-Control": "no-store"})

def load_profile(public_id):
    with database() as conn:
        row = conn.execute("SELECT * FROM profiles WHERE id=?", (public_id,)).fetchone()
    return row

def authorize(conn, value, expected=None):
    if not value.startswith("Bearer ") or len(value)>512:
        raise HTTPException(403, "Check your pairing key")
    row = conn.execute("SELECT * FROM profiles WHERE key_hash=?", (digest(value[7:]),)).fetchone()
    if not row or (expected is not None and expected != row["id"]):
        raise HTTPException(403, "Check your pairing key for this profile")
    return row

def snapshot(row):
    now = time.time()
    records = [s for s in json.loads(row["records"]) if s["end"] > now-86400]
    active = row["expires"] > now and bool(records)
    if active:
        records[-1]["end"] = min(now, row["expires"])
    return dict(id=row["id"], name=row["name"], records=records, active=active,
                manual=bool(row["manual"]) and active, now=now, expires=row["expires"],
                ai=bool(os.getenv("AI_MODEL")))

def notify(public_id):
    for event in listeners.get(public_id, ()):
        event.set()

@app.get("/health")
async def health():
    return {"ok": True}

@app.get("/")
async def index():
    return FileResponse(root/"index.html")

@app.get("/studio.png")
async def studio():
    return FileResponse(root/"studio.png")

@app.get("/profiles/{public_id}")
async def read_profile(public_id: str):
    row = load_profile(public_id)
    if not row:
        raise HTTPException(404, "Profile not found")
    return JSONResponse(snapshot(row), headers={"Cache-Control": "no-store"})

@app.post("/pair")
async def pair(authorization: str = Header("")):
    with database() as conn:
        row = authorize(conn, authorization)
    return JSONResponse({"id": row["id"], "name": row["name"]},
                        headers={"Cache-Control": "no-store"})

@app.websocket("/live")
@app.websocket("/live/{public_id}")
async def live(ws: WebSocket, public_id: str = "shahan"):
    row = load_profile(public_id)
    await ws.accept()
    if not row:
        await ws.send_json({"error": "Profile not found"})
        await ws.close(code=1008)
        return
    event = asyncio.Event()
    listeners.setdefault(public_id, set()).add(event)
    async def send():
        while True:
            event.clear()
            current = load_profile(public_id)
            if not current:
                await ws.close(code=1008)
                return
            await ws.send_json(snapshot(current))
            try:
                await asyncio.wait_for(event.wait(), 3)
            except asyncio.TimeoutError:
                pass
    task = asyncio.create_task(send())
    try:
        while (await ws.receive())["type"] != "websocket.disconnect":
            pass
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError, RuntimeError, OSError):
            await task
        listeners[public_id].discard(event)
        if not listeners[public_id]:
            del listeners[public_id]

@app.post("/status")
async def update(data: dict, authorization: str = Header("")):
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = authorize(conn, authorization, data.get("id"))
        public_id = row["id"]
        sessions = json.loads(row["records"])
        expires, manual = row["expires"], bool(row["manual"])
        now = time.time()
        sessions = [s for s in sessions if s["end"] > now-86400]
        category = data.get("category")
        auto = data.get("auto") is True
        if auto and manual and expires > now:
            return {"override": True}
        if category == "Resume" and not auto:
            if manual and sessions:
                expires = min(expires, now)
                sessions[-1]["end"] = expires
            manual = False
        elif category in activities:
            if not sessions or now >= expires or sessions[-1]["category"] != category or manual == auto:
                if sessions:
                    sessions[-1]["end"] = min(now, sessions[-1]["end"])
                sessions.append(dict(category=category, start=now, source="Windows" if auto else "Manual"))
            manual = not auto
            expires = now+(20 if auto else 1800)
            sessions[-1]["end"] = expires
        else:
            raise HTTPException(422, "Unknown activity")
        conn.execute("UPDATE profiles SET records=?,expires=?,manual=? WHERE id=?",
                     (json.dumps(sessions[-2000:]), expires, int(manual), public_id))
    notify(public_id)
    return {"ok": True, "id": public_id}

@app.post("/insight")
async def insight(data: dict | None = None, authorization: str = Header("")):
    with database() as conn:
        row = authorize(conn, authorization, (data or {}).get("id"))
    if not os.getenv("AI_MODEL"):
        raise HTTPException(503, "AI model not configured")
    if time.monotonic() - ai_times.get(row["id"], -60) < 60:
        raise HTTPException(429, "Wait a minute before generating another summary")
    ai_times[row["id"]] = time.monotonic()
    totals = {}
    state = snapshot(row)
    for s in state["records"]:
        name = s["category"]
        totals[name] = totals.get(name, 0)+round(s["end"]-max(s["start"], state["now"]-86400))
    payload = dict(model=os.environ["AI_MODEL"], messages=[dict(role="user", content=
        "Summarize my last 24 hours of recorded activity in two short sentences. Use minutes. Never infer intent. Seconds per category: "+json.dumps(totals))])
    def generate():
        req = Request(os.getenv("AI_URL", "http://127.0.0.1:11434/v1/chat/completions"), json.dumps(payload).encode(),
            {"Content-Type": "application/json", "Authorization": "Bearer "+os.getenv("AI_KEY", "local")})
        with urlopen(req, timeout=40) as response:
            return {"text": json.load(response)["choices"][0]["message"]["content"]}
    try:
        return await asyncio.to_thread(generate)
    except Exception:
        raise HTTPException(502, "Model unavailable")

if __name__ == "__main__":
    uvicorn.run(app, host=os.getenv("PULSE_HOST", "127.0.0.1"), port=int(os.getenv("PORT", "8765")), access_log=False)
