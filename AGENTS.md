# Nriju repository instructions

Follow these rules whenever editing this repository. For an explicit cleanup task, read `docs/commands/cleanup.md` first. The current file and its actual consumers are the source of truth; never assume an earlier generated patch is installed.

## Goals, in order

1. Remove stale code: unused imports, dead branches, commented-out code and leftover debug logging. Preserve operational, audit, error and security logging. Verify dependencies and side effects before removal.
2. In functional components, put declarations (hooks, state, refs, derived values) first, then named functions/handlers/render helpers, then `return`. Preserve hook order, dependency availability, guard semantics and execution order. If an effect needs a callback, or a guard protects a derived value, keep the required dependency order rather than forcing a risky move. Do not move hooks behind conditional returns. Module configuration arrays remain named module-scope `const` values.
3. Prefer legible, understandable and optimal code. Keep the existing file architecture; no speculative abstractions.
4. Never call `.map()` directly on an inline array literal, including arrays of objects, primitive values and spread entries. Declare a named array first. Keep static configuration at module scope and dynamic arrays in the component or function scope where their dependencies are available. Preserve conditional evaluation, callback scope and element order. This rule applies to all first-party JavaScript and JSX, including backend code, tests and scripts.

## Better Comments convention

| Prefix     | Meaning                                                       | Placement |
| ---------- | ------------------------------------------------------------- | --------- |
| `// *`     | Declaration: state, hook, ref, derived value                  | Above     |
| `// ?`     | Function: handler, callback, helper                           | Above     |
| `// !`     | Non-obvious transformation, edge case or dependency rationale | Above     |
| `// TODO:` | Real follow-up or technical debt                              | Above     |

Use plain section labels, and `// ---` between meaningful groups. Do not add trailing comments. Comment above every meaningful declaration and function in a functional component; fold trivial transforms into their parent declaration group. A short purpose label for a declaration satisfies the coverage rule; avoid paraphrasing its syntax. Keep rationale rather than redundant descriptive prose. Add `{/* Label */}` immediately above each distinct JSX block, not trivial wrappers. JSX comments in a conditional expression must be syntactically valid. `AdminPrimitives.jsx` uses plain `//` one-liners, no JSDoc. Backend controller handlers follow the controller-specific documentation and export rules below; preserve the meaning of existing route documentation. Plain JS (non-controller), CSS and HTML only need useful above-code comments. Do not edit vendor/generated sources or license notices.

## Backend controller documentation and exports

- Document every HTTP controller handler immediately above its declaration, in this exact order and uppercase spelling:

  ```js
  // @DESCRIPTION Describe the operation.
  // @ROUTE GET /api/resource
  // @ACCESS Public or the actual required role/permission
  ```

  The example is illustrative. Derive actual methods, mounted paths and access requirements from `Backend/server.js`, the route files and middleware. Include all registered aliases or methods where relevant. Do not invent a route or access policy. Private helpers without a direct HTTP endpoint use `// ?` and `// !` as appropriate; they are not route handlers.

- Declare handlers locally (for example `const getResource = ...`) and export the existing public controller functions together in one named `export { ... };` block at the bottom of the file. Do not use individual `export const` or `export function` declarations in controller files.
- Preserve handler names, existing exports, middleware, route registrations, asynchronous wrappers and access checks. Do not expose private helpers or change the controller API during cleanup.

## Separate visual standards

- Public pages: benchmark styling, typography, buttons, cards, fields and interaction states against the account pages. Retain editorial/storefront layouts where appropriate.
- Admin pages: benchmark only against the established admin UI (Products, Users, Inventory, Orders; AdminPrimitives and AdminModalPrimitives). Do not transplant account banners or customer page layout into the Admin Portal.
- Courier and pickup workspaces retain their operational layouts and use the same button, hover, modal-action and control styling as the Admin Portal. Public and account pages share their own established visual standard. Propose layout changes before applying.
- Navigation and directional actions use `ChevronLeft` / `ChevronRight` instead of `ArrowLeft` / `ArrowRight`. Preserve arrow-key names, data-change arrows, sorting and external-link icons when they convey different meaning.
- All application button and hover colours belong in `client/src/styles/index.css`. Use direct semantic `btn-*` and `nr-hover-*` classes; no local button style aliases, new stylesheets or hardcoded hover colour copies. Preserve active/selected state, keyboard focus, disabled state, reduced motion and control-specific dimensions. Use `btn-compact` for dense table actions and `nr-quantity` for cart stepper controls. Semantic danger/success/warning colours and contextual inverse controls are intentional variants, not separate style systems.

- Use an ordinary ASCII hyphen (`-`) in place of U+2014 in all first-party source, documentation, comments and authored app copy. Do not introduce U+2014 via escapes or HTML entities. Preserve user-entered content and vendor/generated files.

## Hard constraints

- Never change UI or layout without prior proposal and approval. A cleanup-only request is not UI-redesign approval.
- Preserve behaviour unless a necessary change is explicitly proposed, explained and approved. This includes validation, data, hooks, query keys, API calls, authorization, route aliases, keyboard/hover behavior, timers, side effects, CSS specificity and rendered DOM.
- No hypothetical future refactors, feature flags or compatibility shims. Remove code verified to be unused by the complete current project; do not delete a migration, asset, route, script, test or public API just because no static import references it. Check runtime entrypoints, dynamic imports, documentation, package scripts and data-driven usage.
- Do not remove tests for existing behavior to make checks green. Never run a production seed, migration, real payment, live email or destructive database operation during cleanup. No secret logging.
- Preserve the architectural shape of each file. Keep shared styles direct; do not re-export CSS class aliases through a chain of unrelated modules.

## Process and verification

Read whole files and consumers; list findings and scope; perform only safe changes; re-read the result and review the diff. Use the grouped formatting and validation sequence in `docs/commands/cleanup.md` for each cleanup patch. Where possible, render affected routes in a browser at desktop and mobile sizes, test focus/hover/empty/error states, and check console. Run opt-in integration tests against disposable databases only. Report what actually passed, failed or was not run. If a behavior or visual correction is discovered, stop that change at the proposal stage until approved.
