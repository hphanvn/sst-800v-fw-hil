# File: bench_ui/server.py
# Responsibility: FastAPI HTTP/WebSocket SCADA server and 50 Hz real-time pacing loop.
# Contract: Exposes create_app(work_dir) and create_default_app() with zero import-time side effects.
# Invariant: INVARIANT: Validates CmdAction at border and rejects cross-origin WS connections (1008).
"""FastAPI + WebSocket HIL SCADA bridge for MV-SST-800V C11 Digital Twin."""

from __future__ import annotations

import asyncio
import json
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, TypeAdapter, ValidationError

from bench_ui.bench_state import ALLOWED_COMMANDS, BenchState, CmdAction
from bench_ui.blackbox_parser import parse_blackbox_dump

logger = logging.getLogger(__name__)
STATIC_DIR = Path(__file__).resolve().parent / "static"
CMD_ACTION_ADAPTER: TypeAdapter[CmdAction] = TypeAdapter(CmdAction)


class CmdRequest(BaseModel):
    action: str


def _is_allowed_ws_origin(origin: str | None) -> bool:
    if not origin:
        return True
    parsed = urlparse(origin)
    return parsed.scheme in ("http", "https") and parsed.hostname in ("127.0.0.1", "localhost", "::1")


def create_app(work_dir: Path | None = None) -> FastAPI:
    bench = BenchState(work_dir=work_dir)

    async def pacing_loop() -> None:
        while True:
            await asyncio.sleep(0.02)
            async with bench.lock:
                sub_ms = 4 if bench.speed_scale > 0.5 else 1
                iters = 5 if bench.speed_scale > 0.5 else 2
                samples = []
                for _ in range(iters):
                    bench.sim.step_ms(sub_ms)
                    samples.append(bench.sim.telemetry().to_dict())
                payload = json.dumps(bench.build_frame(samples))

            dead: list[WebSocket] = []
            for ws in list(bench.clients):
                try:
                    await ws.send_text(payload)
                except (WebSocketDisconnect, RuntimeError, OSError):
                    logger.debug("Dropping disconnected WebSocket client")
                    dead.append(ws)
            for ws in dead:
                bench.clients.discard(ws)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        task = asyncio.create_task(pacing_loop())
        try:
            yield
        finally:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                logger.debug("Pacing loop cancelled on shutdown")
            bench.close()

    app = FastAPI(title="MV-SST-800V HIL SCADA Bench", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^https?://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$",
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
        allow_credentials=False,
    )
    app.state.bench = bench

    @app.middleware("http")
    async def disable_static_cache(request: Request, call_next: Any) -> Any:
        response = await call_next(request)
        if request.url.path == "/" or request.url.path.startswith("/static/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/")
    async def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/api/telemetry")
    async def get_telemetry() -> dict[str, Any]:
        async with bench.lock:
            return bench.build_frame()

    @app.post("/api/cmd")
    async def post_cmd(req: CmdRequest) -> dict[str, Any]:
        try:
            action = CMD_ACTION_ADAPTER.validate_python(req.action)
        except ValidationError as exc:
            raise HTTPException(status_code=400, detail=f"Unsupported command: {req.action}") from exc
        async with bench.lock:
            res = bench.execute_action(action)
            res["state"] = bench.build_frame()
            return res

    @app.get("/api/blackbox")
    async def get_blackbox() -> dict[str, Any]:
        async with bench.lock:
            raw = bench.sim.blackbox_raw()
        if not raw:
            raise HTTPException(status_code=404, detail="No Black-Box capture available")
        try:
            return parse_blackbox_dump(raw)
        except ValueError as exc:
            raise HTTPException(status_code=500, detail=f"Corrupt blackbox dump: {exc}") from exc

    @app.websocket("/ws/telemetry")
    async def ws_telemetry(ws: WebSocket) -> None:
        if not _is_allowed_ws_origin(ws.headers.get("origin")) or len(bench.clients) >= 16:
            await ws.close(code=1008)
            return
        await ws.accept()
        bench.clients.add(ws)
        try:
            async with bench.lock:
                await ws.send_text(json.dumps(bench.build_frame()))
            while True:
                msg = await ws.receive_text()
                if len(msg) > 1024:
                    continue
                try:
                    data = json.loads(msg)
                except json.JSONDecodeError:
                    continue
                if isinstance(data, dict):
                    action = data.get("action")
                    if isinstance(action, str) and action in ALLOWED_COMMANDS:
                        async with bench.lock:
                            bench.execute_action(action)
        except WebSocketDisconnect:
            logger.debug("WebSocket client disconnected")
        finally:
            bench.clients.discard(ws)

    return app


def create_default_app() -> FastAPI:
    raw_dir = os.environ.get("SST_BENCH_WORKDIR")
    return create_app(work_dir=Path(raw_dir) if raw_dir else None)
