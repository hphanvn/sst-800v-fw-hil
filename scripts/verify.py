#!/usr/bin/env python3
# File: scripts/verify.py
# Responsibility: Canonical single-command verification runner for boundaries, C11, zero-heap, and pytest.
# Contract: Runs check_boundaries, CMake build + unit tests, check_zero_heap, optional ruff, and pytest.
# Invariant: INVARIANT: Fails fast on first non-zero exit code; never suppresses failing checks.
"""Canonical verification runner for sst-800v-fw-hil."""

from __future__ import annotations

import argparse
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def run_step(name: str, cmd: list[str], env: dict[str, str] | None = None) -> None:
    print(f"\n==> [{name}] {' '.join(cmd)}")
    res = subprocess.run(cmd, cwd=ROOT, env=env, check=False)
    if res.returncode != 0:
        raise SystemExit(res.returncode)


def resolve_artifacts(build_dir: Path) -> tuple[Path, Path, Path]:
    is_win = platform.system() == "Windows"
    unit_candidates = [
        build_dir / "Release" / "sst_unit_tests.exe",
        build_dir / "sst_unit_tests.exe",
        build_dir / "sst_unit_tests",
    ]
    sim_candidates = [
        build_dir / "Release" / "sst_sim.dll",
        build_dir / "sst_sim.dll",
        build_dir / "libsst_sim.so",
    ]
    lib_candidates = [
        build_dir / "Release" / "sst_firmware_core.lib",
        build_dir / "libsst_firmware_core.a",
    ]
    unit_bin = next((p for p in unit_candidates if p.exists()), unit_candidates[0 if is_win else 2])
    sim_lib = next((p for p in sim_candidates if p.exists()), sim_candidates[0 if is_win else 2])
    core_lib = next((p for p in lib_candidates if p.exists()), lib_candidates[0 if is_win else 1])
    return unit_bin, sim_lib, core_lib


def main() -> int:
    parser = argparse.ArgumentParser(description="Canonical verify runner.")
    parser.add_argument("--build-dir", default=None, help="CMake build directory")
    parser.add_argument("--asan", action="store_true", help="Enable ASan + UBSan build")
    parser.add_argument("--strict-lint", action="store_true", help="Fail if ruff is not installed")
    parser.add_argument("--skip-ui", action="store_true", help="Skip FastAPI UI bridge test when fastapi is absent")
    args = parser.parse_args()

    is_win = platform.system() == "Windows"
    default_dir = "build" if is_win else ("build-wsl-asan" if args.asan else "build-wsl")
    build_dir = ROOT / (args.build_dir or default_dir)
    py = sys.executable

    run_step("boundaries", [py, "scripts/check_boundaries.py"])

    cfg_cmd = ["cmake", "-B", str(build_dir), f"-DCMAKE_BUILD_TYPE={'Debug' if args.asan else 'Release'}"]
    if args.asan:
        cfg_cmd.append("-DSST_ENABLE_SANITIZERS=ON")
    run_step("cmake-configure", cfg_cmd)

    build_cmd = ["cmake", "--build", str(build_dir), "--parallel"]
    if is_win:
        build_cmd.extend(["--config", "Debug" if args.asan else "Release"])
    run_step("cmake-build", build_cmd)

    unit_bin, sim_lib, core_lib = resolve_artifacts(build_dir)
    run_step("c-unit-tests", [str(unit_bin)])

    zh_cmd = [py, "tests/unit/check_zero_heap.py"]
    if core_lib.suffix == ".a" and shutil.which("nm"):
        zh_cmd.extend(["--lib", str(core_lib)])
    run_step("zero-heap", zh_cmd)

    if shutil.which("ruff"):
        run_step("ruff", ["ruff", "check", "."])
    elif args.strict_lint:
        print("ERROR: ruff not found on PATH (--strict-lint enabled).", file=sys.stderr)
        return 1

    env = dict(os.environ)
    env["SST_SIM_LIB"] = str(sim_lib)
    pytest_targets = ["tests/unit", "tests/sil/test_fault_injection.py"] if args.skip_ui else ["tests/unit", "tests/sil"]
    run_step("pytest", [py, "-m", "pytest", "-v", *pytest_targets], env=env)
    print("\nALL VERIFICATION CHECKS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
