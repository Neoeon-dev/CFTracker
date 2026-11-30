import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from .api import admin, me
from .config import settings
from .db import engine
from .errors import install_error_handlers
from .logging_setup import configure_logging, request_id_var

configure_logging(settings.log_level)
log = logging.getLogger("cfquest.http")

app = FastAPI(title="CF//QUEST API", version="4.0.0")
install_error_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def request_context(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    token = request_id_var.set(rid)
    started = time.monotonic()
    try:
        response = await call_next(request)
    finally:
        request_id_var.reset(token)
    response.headers["X-Request-Id"] = rid
    log.info("request", extra={"fields": {
        "request_id": rid, "method": request.method, "path": request.url.path,
        "status": response.status_code, "ms": int((time.monotonic() - started) * 1000),
    }})
    return response


@app.get("/api/health")
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("select 1"))
        db_ok = True
    except Exception:
        db_ok = False
    return {"ok": db_ok, "database": db_ok, "version": app.version}


app.include_router(me.router)
app.include_router(admin.router)
