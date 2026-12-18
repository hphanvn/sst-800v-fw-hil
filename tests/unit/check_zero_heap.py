#!/usr/bin/env python3
# File: tests/unit/check_zero_heap.py
# Responsibility: Mechanical bouncer verifying zero heap, zero OS headers, and <250 line budget.
# Contract: Scans firmware/{common,supervisor,power_cell} and optional archive symbols via nm.
# Invariant: INVARIANT: Fails build if forbidden headers, heap symbols, or >=250 line files appear.
"""Verify zero dynamic allocation, zero forbidden headers, and <250 line budget in portable firmware."""

import argparse
import re
import subprocess
import sys
from pathlib import Path

PORTABLE_DIRS = [
    Path("firmware/common"),
    Path("firmware/supervisor"),
    Path("firmware/power_cell"),
]

FORBIDDEN_HEADERS = [
    r"<\s*stdlib\.h\s*>",
    r"<\s*stdio\.h\s*>",
    r"<\s*windows\.h\s*>",
    r"<\s*unistd\.h\s*>",
    r"<\s*pthread\.h\s*>",
    r"stm32",
]

FORBIDDEN_CALLS = [
    r"\bmalloc\s*\(",
    r"\bfree\s*\(",
    r"\bcalloc\s*\(",
    r"\brealloc\s*\(",
]

MAX_LINES = 250


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lib", type=Path, default=None, help="Optional static archive to inspect with nm")
    parser.add_argument("--nm", default="nm", help="nm binary to use when --lib is provided")
    args = parser.parse_args()

    errors = []
    for d in PORTABLE_DIRS:
        if not d.exists():
            errors.append(f"Missing directory: {d}")
            continue
        for f in sorted(d.iterdir()):
            if f.suffix not in (".c", ".h"):
                continue
            text = f.read_text(encoding="utf-8")
            lines = text.splitlines()
            if len(lines) >= MAX_LINES:
                errors.append(f"{f}: {len(lines)} lines (must be < {MAX_LINES})")
            for pat in FORBIDDEN_HEADERS:
                if re.search(pat, text, re.IGNORECASE):
                    errors.append(f"{f}: forbidden header match '{pat}'")
            for pat in FORBIDDEN_CALLS:
                if re.search(pat, text):
                    errors.append(f"{f}: forbidden heap call match '{pat}'")

    if args.lib is not None:
        if not args.lib.exists():
            errors.append(f"Library not found for symbol check: {args.lib}")
        else:
            res = subprocess.run([args.nm, "-u", str(args.lib)], capture_output=True, text=True, check=False)
            if res.returncode != 0:
                errors.append(f"{args.nm} -u {args.lib} failed (rc={res.returncode}): {res.stderr.strip()}")
            else:
                for sym in ("malloc", "free", "calloc", "realloc"):
                    if re.search(rf"\b{sym}\b", res.stdout):
                        errors.append(f"{args.lib}: undefined symbol '{sym}' found")

    if errors:
        for e in errors:
            print(f"ERROR: {e}", file=sys.stderr)
        return 1

    print("ZERO-HEAP & PORTABILITY CHECK PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
