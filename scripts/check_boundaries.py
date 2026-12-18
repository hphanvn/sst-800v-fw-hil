#!/usr/bin/env python3
"""Zero-dependency mechanical bouncer for container boundaries, size, and anti-cheat rules."""

from __future__ import annotations

import argparse
import ast
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path, PurePosixPath


@dataclass(frozen=True)
class Container:
    name: str
    rel_path: PurePosixPath
    front_doors: tuple[str, ...]
    allowed_deps: frozenset[str]


@dataclass(frozen=True)
class Violation:
    rule: str
    what: str
    where: str
    why: str
    how_to_fix: str

    def format(self) -> str:
        return f"[VIOLATION] {self.rule}\n  WHAT:       {self.what}\n  WHERE:      {self.where}\n  WHY:        {self.why}\n  HOW TO FIX: {self.how_to_fix}"


DEFAULT_CONFIG: dict = {
    "max_file_lines": 300,
    "extensions": [".py", ".ts", ".tsx", ".js", ".jsx", ".c", ".cc", ".cpp", ".h", ".hpp"],
    "ignore_dirs": [".git", "node_modules", "dist", "build", ".venv", "__pycache__", "vendor"],
    "scan_roots": ["."],
    "banned_patterns": ["@ts-ignore", "@ts-nocheck", "# type: ignore", "NOLINT", "TODO:", "FIXME:"],
    "invariant_marker": "INVARIANT:",
    "containers": {},
}
_DOORS = ["index.ts", "__init__.py", "public_api.h"]
STARTER_CONTAINERS: dict = {
    "shared": {"path": "src/shared", "front_doors": _DOORS, "allowed_deps": []},
    "billing": {"path": "src/billing", "front_doors": _DOORS, "allowed_deps": ["shared"]},
    "orders": {"path": "src/orders", "front_doors": _DOORS, "allowed_deps": ["shared", "billing"]},
}
JS_EXTS = {".ts", ".tsx", ".js", ".jsx"}
C_EXTS = {".c", ".cc", ".cpp", ".h", ".hpp"}
JS_IMPORT_RES = (
    re.compile(r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]"""),
    re.compile(r"""(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)"""),
)
C_INCLUDE_RE = re.compile(r"""^\s*#\s*include\s*[<"]([^">]+)[">]""")
C_COMMENT_OR_STR_RE = re.compile(r"""'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|//[^\n]*|/\*[\s\S]*?\*/""")


def strip_c_style_comments(text: str) -> str:
    """Strip // and /* */ comments outside string literals, preserving line numbers."""
    return C_COMMENT_OR_STR_RE.sub(lambda m: m.group(0) if m.group(0)[0] in "'\"`" else "\n" * m.group(0).count("\n"), text)


def load_config(config_path: Path, explicit: bool) -> dict:
    if not config_path.exists():
        if explicit:
            sys.exit(print(f"ERROR: Config file not found: {config_path}", file=sys.stderr) or 2)
        return dict(DEFAULT_CONFIG)
    try:
        data = json.loads(config_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        sys.exit(print(f"ERROR: Failed to read {config_path}: {exc}", file=sys.stderr) or 2)
    if not isinstance(data, dict) or not isinstance(data.get("containers", {}), dict):
        sys.exit(print(f"ERROR: Invalid config schema in {config_path}", file=sys.stderr) or 2)
    return data


def parse_containers(cfg: dict) -> dict[str, Container]:
    containers: dict[str, Container] = {}
    for name, raw in cfg.get("containers", {}).items():
        if not isinstance(raw, dict) or not isinstance(raw.get("path"), str) or not raw["path"].strip("/\\"):
            sys.exit(print(f"ERROR: Container '{name}' must be an object with a non-empty string 'path'.", file=sys.stderr) or 2)
        containers[name] = Container(
            name=name,
            rel_path=PurePosixPath(raw["path"].replace("\\", "/").strip("/")),
            front_doors=tuple(str(d).replace("\\", "/").lstrip("/") for d in raw.get("front_doors", [])),
            allowed_deps=frozenset(str(d) for d in raw.get("allowed_deps", [])),
        )
    return containers


def find_container(rel_path: PurePosixPath, containers: dict[str, Container]) -> Container | None:
    matches = [c for c in containers.values() if rel_path == c.rel_path or c.rel_path in rel_path.parents]
    return max(matches, key=lambda c: len(c.rel_path.parts), default=None)


def is_front_door(subpath: PurePosixPath, target: Container, allow_dir_index: bool) -> bool:
    if str(subpath) in ("", "."):
        return allow_dir_index
    sub_str = subpath.as_posix()
    return any(sub_str == d or sub_str == PurePosixPath(d).with_suffix("").as_posix() for d in target.front_doors)


def check_target_access(
    src_c: Container | None, target: Container, subpath: PurePosixPath, allow_dir: bool,
    rel_file: PurePosixPath, line_no: int, specifier: str,
) -> list[Violation]:
    if src_c is not None and src_c.name == target.name:
        return []
    violations, where = [], f"{rel_file.as_posix()}:{line_no}"
    if src_c is not None and target.name not in src_c.allowed_deps:
        allowed = ", ".join(sorted(src_c.allowed_deps)) or "none"
        violations.append(Violation("DISALLOWED_DEPENDENCY", f"Container '{src_c.name}' imports disallowed container '{target.name}' ({specifier}).", where, f"'{src_c.name}' may only depend on: [{allowed}].", f"Remove dependency on '{target.name}', or invert via an interface in an allowed container."))
    if not is_front_door(subpath, target, allow_dir):
        doors = ", ".join(target.front_doors) or "<front_door>"
        violations.append(Violation("FRONT_DOOR_VIOLATION", f"Direct import of private internal '{specifier}' inside container '{target.name}'.", where, "Bypassing a container's Single Front Door couples callers to internal layout.", f"Import only from '{target.name}' front door ({doors}) and export the symbol there."))
    return violations


def resolve_posix(base_dir: PurePosixPath, rel_spec: str) -> PurePosixPath | None:
    parts = list(base_dir.parts) if str(base_dir) != "." else []
    for seg in rel_spec.replace("\\", "/").split("/"):
        if seg == "..":
            if not parts:
                return None
            parts.pop()
        elif seg not in ("", "."):
            parts.append(seg)
    return PurePosixPath(*parts) if parts else PurePosixPath(".")


def resolve_non_relative(spec: str, containers: dict[str, Container]) -> tuple[Container, PurePosixPath] | None:
    norm = PurePosixPath(spec.replace("\\", "/").strip("/"))
    c = find_container(norm, containers)
    if c is not None:
        return c, (PurePosixPath(*norm.parts[len(c.rel_path.parts) :]) if norm != c.rel_path else PurePosixPath("."))
    if norm.parts and norm.parts[0] in containers:
        c = containers[norm.parts[0]]
        return c, (PurePosixPath(*norm.parts[1:]) if len(norm.parts) > 1 else PurePosixPath("."))
    return None


def scan_specifier_imports(
    text: str, rel_file: PurePosixPath, src_c: Container | None,
    containers: dict[str, Container], regexes: tuple[re.Pattern[str], ...], allow_dir: bool,
) -> list[Violation]:
    out: list[Violation] = []
    for idx, line in enumerate(strip_c_style_comments(text).splitlines(), start=1):
        for pat in regexes:
            for m in pat.finditer(line):
                spec = m.group(1)
                if spec.startswith("."):
                    resolved = resolve_posix(rel_file.parent, spec)
                    target = find_container(resolved, containers) if resolved else None
                    if target is None or resolved is None:
                        continue
                    sub = PurePosixPath(*resolved.parts[len(target.rel_path.parts) :]) if resolved != target.rel_path else PurePosixPath(".")
                else:
                    hit = resolve_non_relative(spec, containers)
                    if hit is None:
                        continue
                    target, sub = hit
                out.extend(check_target_access(src_c, target, sub, allow_dir, rel_file, idx, spec))
    return out


def check_python_mod(
    root: Path, mod_parts: list[str], imported_names: list[str], src_c: Container | None,
    containers: dict[str, Container], rel_file: PurePosixPath, line_no: int, specifier: str,
) -> list[Violation]:
    hit = resolve_non_relative("/".join(mod_parts), containers) if mod_parts else None
    if hit is None:
        out: list[Violation] = []
        for name in imported_names:
            sub_hit = resolve_non_relative("/".join([*mod_parts, name]), containers)
            if sub_hit is not None:
                target, sub = sub_hit
                out.extend(check_target_access(src_c, target, sub, True, rel_file, line_no, f"{specifier}.{name}" if specifier else name))
        return out
    target, sub = hit
    if str(sub) == ".":
        priv_out: list[Violation] = []
        for name in imported_names:
            cand_dir, cand_py = root / target.rel_path / name, root / target.rel_path / f"{name}.py"
            if (cand_py.is_file() or (cand_dir / "__init__.py").is_file()) and not is_front_door(PurePosixPath(name), target, False):
                priv_out.extend(check_target_access(src_c, target, PurePosixPath(name), True, rel_file, line_no, f"{specifier}.{name}"))
        if priv_out:
            return priv_out
    return check_target_access(src_c, target, sub, True, rel_file, line_no, specifier)


def resolve_py_parts(rel_file: PurePosixPath, level: int, module: str) -> list[str] | None:
    parts = [p for p in module.split(".") if p]
    if level == 0:
        return parts
    base = resolve_posix(rel_file.parent, "/".join([".."] * (level - 1)))
    if base is None:
        return None
    return ([] if str(base) == "." else list(base.parts)) + parts


def scan_python_imports(
    root: Path, text: str, rel_file: PurePosixPath, src_c: Container | None, containers: dict[str, Container]
) -> list[Violation]:
    out: list[Violation] = []
    try:
        tree = ast.parse(text)
    except SyntaxError as exc:
        print(f"WARNING: Could not parse Python AST in {rel_file.as_posix()}: {exc}", file=sys.stderr)
        return out
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                out.extend(check_python_mod(root, alias.name.split("."), [], src_c, containers, rel_file, node.lineno, alias.name))
        elif isinstance(node, ast.ImportFrom):
            parts = resolve_py_parts(rel_file, node.level, node.module or "")
            if parts is not None:
                names = [a.name for a in node.names if a.name != "*"]
                spec = ("." * node.level) + (node.module or "")
                out.extend(check_python_mod(root, parts, names, src_c, containers, rel_file, node.lineno, spec))
    return out


def scan_file(root: Path, file_path: Path, cfg: dict, containers: dict[str, Container]) -> list[Violation]:
    rel_file = PurePosixPath(file_path.relative_to(root).as_posix())
    try:
        text = file_path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        print(f"WARNING: Could not read {rel_file.as_posix()}: {exc}", file=sys.stderr)
        return []
    lines, violations, max_lines = text.splitlines(), [], int(cfg.get("max_file_lines", 300))
    if len(lines) > max_lines:
        violations.append(Violation("MAX_FILE_LINES", f"File has {len(lines)} lines (limit: {max_lines}).", f"{rel_file.as_posix()}:{max_lines + 1}", "Oversized files dilute AI context and signal mixed responsibilities.", f"Split cohesive sub-responsibilities into domain-named modules under {max_lines} lines."))
    inv_marker, banned = str(cfg.get("invariant_marker", "INVARIANT:")), [str(p) for p in cfg.get("banned_patterns", [])]
    for idx, line in enumerate(lines, start=1):
        if inv_marker not in line:
            violations.extend(Violation("BANNED_PATTERN", f"Found unapproved pattern '{pat}'.", f"{rel_file.as_posix()}:{idx}", "Suppressions and stubs hide defects and bypass mechanical checks.", f"Fix the underlying issue, or add an inline '{inv_marker} <why>' justification.") for pat in banned if pat in line)
    src_c, ext = find_container(rel_file, containers), file_path.suffix.lower()
    if ext in JS_EXTS:
        violations.extend(scan_specifier_imports(text, rel_file, src_c, containers, JS_IMPORT_RES, True))
    elif ext in C_EXTS:
        violations.extend(scan_specifier_imports(text, rel_file, src_c, containers, (C_INCLUDE_RE,), False))
    elif ext == ".py":
        violations.extend(scan_python_imports(root, text, rel_file, src_c, containers))
    return violations


def collect_files(root: Path, cfg: dict, explicit_files: list[str] | None = None) -> list[Path]:
    exts, ignore, self_path = {str(e).lower() for e in cfg.get("extensions", [])}, set(cfg.get("ignore_dirs", [])), Path(__file__).resolve()
    def ok(p: Path) -> bool:
        try:
            rel_parts = p.resolve().relative_to(root).parts
        except ValueError:
            return False
        return not p.is_symlink() and p.is_file() and p.resolve() != self_path and p.suffix.lower() in exts and not any(part in ignore for part in rel_parts)
    if explicit_files:
        return sorted({(root / f if not Path(f).is_absolute() else Path(f)).resolve() for f in explicit_files if ok(root / f if not Path(f).is_absolute() else Path(f))})
    return sorted({p for r in cfg.get("scan_roots", ["."]) if (root / r).exists() for p in (root / r).rglob("*") if ok(p)})


def main() -> int:
    parser = argparse.ArgumentParser(description="Mechanical boundary and quality bouncer.")
    parser.add_argument("--root", default=".", help="Repository root directory")
    parser.add_argument("--config", default=None, help="Config path relative to root (or absolute)")
    parser.add_argument("--init", action="store_true", help="Write starter boundaries.json in --root")
    parser.add_argument("--files", nargs="*", default=None, help="Scan only the specified file(s)")
    args = parser.parse_args()
    root = Path(args.root).resolve()
    cfg_path = (Path(args.config) if Path(args.config).is_absolute() else root / args.config) if args.config else root / "boundaries.json"
    if args.init:
        if cfg_path.exists():
            print(f"ERROR: {cfg_path} already exists.", file=sys.stderr)
            return 2
        starter = {**DEFAULT_CONFIG, "scan_roots": ["src"], "containers": STARTER_CONTAINERS}
        cfg_path.write_text(json.dumps(starter, indent=2) + "\n", encoding="utf-8")
        print(f"Created {cfg_path}")
        return 0
    cfg = load_config(cfg_path, explicit=args.config is not None)
    containers = parse_containers(cfg)
    all_violations = [v for fp in collect_files(root, cfg, args.files) for v in scan_file(root, fp, cfg, containers)]
    if all_violations:
        print("\n".join(v.format() for v in all_violations))
        print(f"\nBoundary check FAILED: {len(all_violations)} violation(s) found.", file=sys.stderr)
        return 1
    print("Boundary check PASSED (0 violations).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
