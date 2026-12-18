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
        return (
            f"[VIOLATION] {self.rule}\n"
            f"  WHAT:       {self.what}\n"
            f"  WHERE:      {self.where}\n"
            f"  WHY:        {self.why}\n"
            f"  HOW TO FIX: {self.how_to_fix}"
        )


JS_EXTS = {".ts", ".tsx", ".js", ".jsx"}
C_EXTS = {".c", ".cc", ".cpp", ".h", ".hpp"}
JS_IMPORT_RES = (
    re.compile(r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]"""),
    re.compile(r"""(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)"""),
)
C_INCLUDE_RE = re.compile(r"""^\s*#\s*include\s*[<"]([^">]+)[">]""")
PY_IMPORT_RE = re.compile(r"""^\s*(?:from\s+([.\w]+)\s+import\s+([^\n#]+)|import\s+([\w.,\s]+))""")


def strip_c_style_comments(text: str) -> str:
    """Strip // and /* */ comments while preserving newline count for line numbers."""
    out: list[str] = []
    i, n = 0, len(text)
    while i < n:
        if text[i : i + 2] == "//":
            while i < n and text[i] != "\n":
                i += 1
        elif text[i : i + 2] == "/*":
            i += 2
            while i < n and text[i : i + 2] != "*/":
                if text[i] == "\n":
                    out.append("\n")
                i += 1
            i += 2
        else:
            out.append(text[i])
            i += 1
    return "".join(out)


def load_config(config_path: Path) -> dict:
    try:
        data = json.loads(config_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"ERROR: Failed to read {config_path}: {exc}", file=sys.stderr)
        sys.exit(2)
    if not isinstance(data, dict) or not isinstance(data.get("containers", {}), dict):
        print(f"ERROR: Invalid config schema in {config_path}", file=sys.stderr)
        sys.exit(2)
    return data


def parse_containers(cfg: dict) -> dict[str, Container]:
    containers: dict[str, Container] = {}
    for name, raw in cfg.get("containers", {}).items():
        rel = PurePosixPath(str(raw["path"]).replace("\\", "/").strip("/"))
        doors = tuple(str(d).replace("\\", "/").lstrip("/") for d in raw.get("front_doors", []))
        deps = frozenset(str(d) for d in raw.get("allowed_deps", []))
        containers[name] = Container(name=name, rel_path=rel, front_doors=doors, allowed_deps=deps)
    return containers


def owner_container(rel_file: PurePosixPath, containers: dict[str, Container]) -> Container | None:
    best: Container | None = None
    for c in containers.values():
        if rel_file == c.rel_path or c.rel_path in rel_file.parents:
            if best is None or len(c.rel_path.parts) > len(best.rel_path.parts):
                best = c
    return best


def match_container_by_path(rel_target: PurePosixPath, containers: dict[str, Container]) -> Container | None:
    for c in sorted(containers.values(), key=lambda x: len(x.rel_path.parts), reverse=True):
        if rel_target == c.rel_path or c.rel_path in rel_target.parents:
            return c
    return None


def is_front_door(subpath: PurePosixPath, target: Container, allow_dir_index: bool) -> bool:
    if str(subpath) in ("", "."):
        return allow_dir_index
    sub_str = subpath.as_posix()
    for door in target.front_doors:
        door_stem = PurePosixPath(door).with_suffix("").as_posix()
        if sub_str == door or sub_str == door_stem:
            return True
    return False


def check_target_access(
    src_container: Container | None,
    target: Container,
    subpath: PurePosixPath,
    allow_dir_index: bool,
    rel_file: PurePosixPath,
    line_no: int,
    specifier: str,
) -> list[Violation]:
    if src_container is not None and src_container.name == target.name:
        return []
    violations: list[Violation] = []
    where = f"{rel_file.as_posix()}:{line_no}"
    if src_container is not None and target.name not in src_container.allowed_deps:
        allowed = ", ".join(sorted(src_container.allowed_deps)) or "none"
        violations.append(Violation(
            rule="DISALLOWED_DEPENDENCY",
            what=f"Container '{src_container.name}' imports disallowed container '{target.name}' ({specifier}).",
            where=where,
            why=f"'{src_container.name}' may only depend on: [{allowed}].",
            how_to_fix=f"Remove the dependency on '{target.name}', or invert via an interface in an allowed container.",
        ))
    if not is_front_door(subpath, target, allow_dir_index):
        doors = ", ".join(target.front_doors) or "<front_door>"
        violations.append(Violation(
            rule="FRONT_DOOR_VIOLATION",
            what=f"Direct import of private internal '{specifier}' inside container '{target.name}'.",
            where=where,
            why="Bypassing a container's Single Front Door couples callers to internal layout.",
            how_to_fix=f"Import only from '{target.name}' front door ({doors}) and export the symbol there.",
        ))
    return violations


def resolve_posix(base_dir: PurePosixPath, rel_spec: str) -> PurePosixPath | None:
    parts = list(base_dir.parts) if str(base_dir) != "." else []
    for seg in rel_spec.replace("\\", "/").split("/"):
        if seg in ("", "."):
            continue
        if seg == "..":
            if not parts:
                return None
            parts.pop()
        else:
            parts.append(seg)
    return PurePosixPath(*parts) if parts else PurePosixPath(".")


def resolve_non_relative(spec: str, containers: dict[str, Container]) -> tuple[Container, PurePosixPath] | None:
    norm = PurePosixPath(spec.replace("\\", "/").strip("/"))
    c = match_container_by_path(norm, containers)
    if c is not None:
        sub = PurePosixPath(*norm.parts[len(c.rel_path.parts) :]) if norm != c.rel_path else PurePosixPath(".")
        return c, sub
    if norm.parts and norm.parts[0] in containers:
        c = containers[norm.parts[0]]
        sub = PurePosixPath(*norm.parts[1:]) if len(norm.parts) > 1 else PurePosixPath(".")
        return c, sub
    return None


def scan_js_imports(
    text: str, rel_file: PurePosixPath, src_c: Container | None, containers: dict[str, Container]
) -> list[Violation]:
    out: list[Violation] = []
    cleaned = strip_c_style_comments(text)
    for idx, line in enumerate(cleaned.splitlines(), start=1):
        for pat in JS_IMPORT_RES:
            for m in pat.finditer(line):
                spec = m.group(1)
                if spec.startswith("."):
                    resolved = resolve_posix(rel_file.parent, spec)
                    if resolved is None:
                        continue
                    target = match_container_by_path(resolved, containers)
                    if target is None:
                        continue
                    sub = PurePosixPath(*resolved.parts[len(target.rel_path.parts) :]) if resolved != target.rel_path else PurePosixPath(".")
                else:
                    hit = resolve_non_relative(spec, containers)
                    if hit is None:
                        continue
                    target, sub = hit
                out.extend(check_target_access(src_c, target, sub, True, rel_file, idx, spec))
    return out


def scan_c_includes(
    text: str, rel_file: PurePosixPath, src_c: Container | None, containers: dict[str, Container]
) -> list[Violation]:
    out: list[Violation] = []
    cleaned = strip_c_style_comments(text)
    for idx, line in enumerate(cleaned.splitlines(), start=1):
        m = C_INCLUDE_RE.match(line)
        if not m:
            continue
        spec = m.group(1)
        if spec.startswith("."):
            resolved = resolve_posix(rel_file.parent, spec)
            target = match_container_by_path(resolved, containers) if resolved else None
            if target is not None and resolved is not None:
                sub = PurePosixPath(*resolved.parts[len(target.rel_path.parts) :])
                out.extend(check_target_access(src_c, target, sub, False, rel_file, idx, spec))
            continue
        hit = resolve_non_relative(spec, containers)
        if hit is not None:
            target, sub = hit
            out.extend(check_target_access(src_c, target, sub, False, rel_file, idx, spec))
    return out


def check_python_mod(
    root: Path,
    mod_parts: list[str],
    imported_names: list[str],
    src_c: Container | None,
    containers: dict[str, Container],
    rel_file: PurePosixPath,
    line_no: int,
    specifier: str,
) -> list[Violation]:
    if not mod_parts:
        return []
    hit = resolve_non_relative("/".join(mod_parts), containers)
    if hit is None:
        return []
    target, sub = hit
    if str(sub) == ".":
        for name in imported_names:
            cand_dir = root / target.rel_path / name
            cand_py = root / target.rel_path / f"{name}.py"
            if (cand_py.is_file() or (cand_dir / "__init__.py").is_file()) and not is_front_door(
                PurePosixPath(name), target, False
            ):
                return check_target_access(src_c, target, PurePosixPath(name), True, rel_file, line_no, f"{specifier}.{name}")
    return check_target_access(src_c, target, sub, True, rel_file, line_no, specifier)


def scan_python_imports(
    root: Path, text: str, rel_file: PurePosixPath, src_c: Container | None, containers: dict[str, Container]
) -> list[Violation]:
    out: list[Violation] = []
    try:
        tree = ast.parse(text)
    except SyntaxError:
        for idx, line in enumerate(text.splitlines(), start=1):
            m = PY_IMPORT_RE.match(line)
            if not m:
                continue
            if m.group(1):
                raw_mod, names = m.group(1), [n.strip().split(" as ")[0] for n in m.group(2).split(",")]
                dots = len(raw_mod) - len(raw_mod.lstrip("."))
                parts = [p for p in raw_mod.lstrip(".").split(".") if p]
                if dots > 0:
                    base = resolve_posix(rel_file.parent, "/".join([".."] * (dots - 1)))
                    if base is not None:
                        parts = list(base.parts) + parts
                out.extend(check_python_mod(root, parts, names, src_c, containers, rel_file, idx, raw_mod))
            elif m.group(3):
                for item in m.group(3).split(","):
                    mod = item.strip().split(" as ")[0].strip()
                    out.extend(check_python_mod(root, mod.split("."), [], src_c, containers, rel_file, idx, mod))
        return out

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                out.extend(check_python_mod(root, alias.name.split("."), [], src_c, containers, rel_file, node.lineno, alias.name))
        elif isinstance(node, ast.ImportFrom):
            names = [a.name for a in node.names if a.name != "*"]
            parts = [p for p in (node.module or "").split(".") if p]
            if node.level > 0:
                base = resolve_posix(rel_file.parent, "/".join([".."] * (node.level - 1)))
                if base is None:
                    continue
                parts = ([] if str(base) == "." else list(base.parts)) + parts
            spec = ("." * node.level) + (node.module or "")
            out.extend(check_python_mod(root, parts, names, src_c, containers, rel_file, node.lineno, spec))
    return out


def scan_file(root: Path, file_path: Path, cfg: dict, containers: dict[str, Container]) -> list[Violation]:
    rel_file = PurePosixPath(file_path.relative_to(root).as_posix())
    try:
        text = file_path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    lines = text.splitlines()
    violations: list[Violation] = []
    max_lines = int(cfg.get("max_file_lines", 300))
    if len(lines) > max_lines:
        violations.append(Violation(
            rule="MAX_FILE_LINES",
            what=f"File has {len(lines)} lines (limit: {max_lines}).",
            where=f"{rel_file.as_posix()}:{max_lines + 1}",
            why="Oversized files dilute AI context and signal mixed responsibilities.",
            how_to_fix=f"Split cohesive sub-responsibilities into domain-named modules under {max_lines} lines.",
        ))

    inv_marker = str(cfg.get("invariant_marker", "INVARIANT:"))
    banned = [str(p) for p in cfg.get("banned_patterns", [])]
    for idx, line in enumerate(lines, start=1):
        if inv_marker in line:
            continue
        for pat in banned:
            if pat in line:
                violations.append(Violation(
                    rule="BANNED_PATTERN",
                    what=f"Found unapproved pattern '{pat}'.",
                    where=f"{rel_file.as_posix()}:{idx}",
                    why="Suppressions and stubs hide defects and bypass mechanical checks.",
                    how_to_fix=f"Fix the underlying issue, or add an inline '{inv_marker} <why>' justification.",
                ))

    src_c = owner_container(rel_file, containers)
    ext = file_path.suffix.lower()
    if ext in JS_EXTS:
        violations.extend(scan_js_imports(text, rel_file, src_c, containers))
    elif ext in C_EXTS:
        violations.extend(scan_c_includes(text, rel_file, src_c, containers))
    elif ext == ".py":
        violations.extend(scan_python_imports(root, text, rel_file, src_c, containers))
    return violations


def collect_files(root: Path, cfg: dict) -> list[Path]:
    exts = {str(e).lower() for e in cfg.get("extensions", [])}
    ignore = set(cfg.get("ignore_dirs", []))
    roots = cfg.get("scan_roots", ["."])
    files: list[Path] = []
    for r in roots:
        base = root / r
        if not base.exists():
            continue
        for p in base.rglob("*"):
            if p.is_file() and p.suffix.lower() in exts and not any(part in ignore for part in p.relative_to(root).parts):
                files.append(p)
    return sorted(set(files))


def main() -> int:
    parser = argparse.ArgumentParser(description="Mechanical boundary and quality bouncer.")
    parser.add_argument("--root", default=".", help="Repository root directory")
    parser.add_argument("--config", default="boundaries.json", help="Config path relative to root (or absolute)")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    cfg_path = Path(args.config)
    if not cfg_path.is_absolute():
        cfg_path = root / cfg_path
    cfg = load_config(cfg_path)
    containers = parse_containers(cfg)

    all_violations: list[Violation] = []
    for file_path in collect_files(root, cfg):
        all_violations.extend(scan_file(root, file_path, cfg, containers))

    if all_violations:
        for v in all_violations:
            print(v.format())
        print(f"\nBoundary check FAILED: {len(all_violations)} violation(s) found.", file=sys.stderr)
        return 1
    print("Boundary check PASSED (0 violations).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
