# Always-On AI Coding Guardrails

## Hard Rules (Non-Negotiable)
- **Blast-Radius Gate:** Before editing, state the exact containers and files to touch. Pause and inspect for leaking boundaries if a task crosses > 2 containers.
- **Single Front Door:** Import other containers ONLY via their public entry point (`index.ts`, `__init__.py`, `public_api.h`). Never deep-import private internals.
- **Size & Naming:** Keep files < 300 lines, nesting <= 2-3 levels, and use domain-prefixed unique filenames (ban generic `utils.*` / `helpers.*`).
- **Protect Invariants:** Never remove or "clean up" code marked `INVARIANT: <why>`.
- **Anti-Cheating Ban:** Never leave empty catch blocks, silent fallback defaults, production `TODO` stubs, or unapproved suppressions (`@ts-ignore`, `# type: ignore`, `NOLINT`) without an inline `INVARIANT:` justification.
- **Strong Verification Only:** For bugs, write a failing repro test first before fixing. Never weaken or delete existing assertions. Ban hollow tests (`is not None`, `toBeTruthy()`, mock-only call counts).

## Mandatory Finish Line
1. Run the repo's single canonical verify command (e.g., `make verify` or `npm run verify`) and `check-boundaries` before declaring work done.
2. Update `PROJECT_MAP.md` if containers, front doors, or dependencies changed.
3. Close every substantive task with a compact **Human Verification Card**:
   - **1. Blast Radius:** containers/files touched + exact contract diff or `None`.
   - **2. Behavior Proof Table:** 3-5 rows (`input -> expected output`) covering happy path, edge/boundary, and error case.
   - **3. Bouncer Status:** exact verify command + pass/fail + confirmation of strong assertions.
   - **4. Map, Invariants & Debt:** `PROJECT_MAP.md` sync status, new `INVARIANT:` fences, out-of-scope drift logged separately.

## Skill Trigger
Load `/ai-coding-patterns` before scaffolding a project/container, designing architecture, refactoring coupled code, or auditing test quality.
