#!/usr/bin/env python3
# File: run_bench.py
# Responsibility: One-command CLI launcher for building sst_sim and starting the 3D SCADA bench.
# Contract: Configures/builds libsst_sim if missing and serves bench_ui:create_default_app.
# Invariant: INVARIANT: Binds strictly to 127.0.0.1 loopback interface.
"""One-command launcher for the MV-SST-800V HIL SCADA Bench."""

from __future__ import annotations

import argparse
import os
import platform
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def build_sim_if_needed(rebuild: bool) -> None:
    is_win = platform.system() == "Windows"
    build_dir = ROOT / ("build" if is_win else "build-wsl")
    lib_candidates = [
        build_dir / ("Release/sst_sim.dll" if is_win else "libsst_sim.so"),
        build_dir / ("sst_sim.dll" if is_win else "libsst_sim.so"),
    ]
    if not rebuild and any(p.exists() for p in lib_candidates):
        return
    print(f"[run_bench] Configuring & building C11 simulator in {build_dir}...")
    subprocess.run(
        ["cmake", "-B", str(build_dir), "-DCMAKE_BUILD_TYPE=Release"],
        cwd=ROOT,
        check=True,
    )
    subprocess.run(
        ["cmake", "--build", str(build_dir), "--config", "Release", "-j"],
        cwd=ROOT,
        check=True,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Launch MV-SST-800V 3D HIL SCADA Bench")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--rebuild", action="store_true")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    build_sim_if_needed(args.rebuild)
    os.environ.setdefault("PYTHONPATH", str(ROOT))
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))

    url = f"http://127.0.0.1:{args.port}"
    if not args.no_browser:
        threading.Timer(1.2, lambda: webbrowser.open(url)).start()

    import uvicorn

    uvicorn.run("bench_ui:create_default_app", factory=True, host="127.0.0.1", port=args.port, log_level="info")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
