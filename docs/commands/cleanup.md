# Cleanup command - reusable instruction

Use this document as an agent prompt, not a shell formatter. The agent must first read `AGENTS.md` and the entire target files.

## Invocation

Ask: **Run the Nriju cleanup workflow in `docs/commands/cleanup.md` for [files/folder]. Cleanup only. Follow AGENTS.md.**

If using an agent that does not automatically read repository instructions, include both documents or explicitly tell it to open them. The shell command `npm run cleanup:check` is a read-only detector, not an AI rewrite engine. `npm run test:unit` runs non-integration `.test.js` files without the Chromium opt-in. Neither command rewrites source or contacts a live payment gateway.

## Workflow

1. Read full file(s), imports, consumers, entrypoints, scripts and relevant tests. Identify actual stale code, dead branches, commented blocks and debug output. Classify uncertain candidates as review-required.
2. Explain any proposed UI or behavior changes and keep them out of cleanup until approved. Confirm that no side-effect import, migration or security/operational log is being removed accidentally.
3. Clean unused symbols and genuinely orphaned comments. Arrange declarations first, then named functions used by rendering, then return, **only where execution order and dependency relationships permit**. Preserve hook order and move any required guard only when safe. Do not inline or extract for hypothetical future use.
4. Apply Better Comments: `// *` declarations, `// ?` functions, `// !` rationale, `// TODO:` genuine debt; plain section labels and `// ---` separators. All above their code. Keep comments short, retain why, fold trivial transforms. Add JSX labels for distinct UI blocks. Apply the controller documentation and grouped export rules below; plain one-line comments in AdminPrimitives. Plain JS/CSS/HTML relaxed.
5. Check navigation icons and shared button/hover classes against `AGENTS.md`; do not change layouts or interaction behaviour under a cleanup-only request. Re-read each edited file, inspect diff and check references. Run read-only checks, unit tests and the client build. Browser-check changed routes if available; use desktop/mobile and existing fixtures. Do not claim unavailable checks succeeded.
6. Deliver changed-file list, deletion evidence, behavior/UI invariants, test results and unresolved risks. No unrelated edits.

## Example

```jsx
const Example = () => {
  // * Draft search value.
  const [search, setSearch] = useState("");

  // * Normalize the search once for matching.
  const normalizedSearch = search.trim().toLowerCase();

  // ---

  // ? Reset the draft when the user clears the filter.
  const clearSearch = () => setSearch("");

  return (
    <section>
      {/* Search */}
      <input value={search} onChange={(event) => setSearch(event.target.value)} />
      {/* Results */}
      <Results query={normalizedSearch} />
      <button onClick={clearSearch}>Clear</button>
    </section>
  );
};
```

## Named arrays before mapping

Do not write inline array literals followed directly by `.map()`, including JSX expressions, primitive arrays and spread arrays. Use named constants for static configuration at module scope and named local arrays for dynamic values. Place the declaration after its dependencies and retain any necessary conditional guard. Preserve mapping callbacks, keys, element order and execution behavior. Apply the rule to all first-party JavaScript and JSX, including controllers, services, tests and maintenance scripts; previously cleaned files are not exempt.

```jsx
// * Static filter options.
const STATUS_OPTIONS = ["active", "archived"];

const StatusOptions = () => (
  <>
    {STATUS_OPTIONS.map((status) => (
      <option key={status}>{status}</option>
    ))}
  </>
);
```

## Backend controller rules

Use `// @DESCRIPTION`, `// @ROUTE`, then `// @ACCESS` directly above every HTTP handler, including handlers used by more than one route. Verify the method, full mounted API path and access requirements against the actual registrations and middleware. Preserve existing access details and document all aliases. Private helpers use the ordinary Better Comments function and rationale labels; do not give them fabricated routes.

Declare all controller functions locally. Export the existing public handlers together in a single `export { ... };` statement at the end of the controller file. Do not use individual `export const` or `export function` declarations. Preserve named exports and handler identity. Apply these rules during the backend application-layer cleanup; do not change routes or authorization to fit a comment.

## Shell checks (PowerShell or other shells)

```powershell
npm run format
npm run cleanup:check
npm run test:unit
npm run test:integration
npm run build --prefix client
```

Client lint uses the already declared ESLint and React Hooks plugin. Repository structural lint also uses that installed ESLint with `scripts/cleanup-eslint.config.mjs` to reject direct array-literal maps and debugger statements in first-party JS/JSX, and to require a final grouped controller export and consecutive nonempty controller documentation tags. It checks structure only, not the semantic accuracy of route/access labels. Unused-variable and effect-dependency reports are warnings for manual review; hook-order, debugger, unreachable-code and syntax errors fail the check. It cannot enforce prose quality, reliably identify all dead files or safely reorder components automatically. Do not use `--fix` as a substitute for this workflow.

The test command excludes `*Integration.test.js` and removes the existing integration URI and browser opt-in variables from its child environment. Use [the disposable integration instructions](phase-2-validation.md) for database testing. Keep unit and integration suites, even if they overlap in subject matter: they test different levels of the system.

Use ASCII hyphens in authored text and comments. The read-only cleanup check rejects U+2014 in first-party source; do not rewrite customer data or generated/vendor files.
