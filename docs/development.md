[FormSpud](../README.md) · [Open Studio](https://formspud.com/) · [Templates](../examples/README.md)

# Development

FormSpud builds two applications from the same TypeScript and Rust sources. Studio includes the editor and a copy of the player. Publishing inserts a project, the WebAssembly calculation engine and the player into an HTML file. Local-file apps can export a filled version offline. See [the integration guide](integration.md) for connected publishing.

[Build and test](#rebuild-and-test) · [Host a copy](hosting.md) · [Add a template](hosting.md#add-a-template) · [Dependency audit](../audit/README.md)

## Source layout

| Location | Responsibility |
| --- | --- |
| [crates/engine](../crates/engine) | Browser-independent Rust parser, reference resolution against instances, cached calculations and attribute evaluation |
| [crates/wasm](../crates/wasm) | Synchronous UTF-8 JSON bridge with Rust-owned memory |
| [web/home.ts](../web/home.ts), [web/home.css](../web/home.css) | Launcher, template search, trials, adoption and opt-in browser recovery |
| [web/model.ts](../web/model.ts) | Project checks and binding human references to UUIDs |
| [web/studio.ts](../web/studio.ts), [web/forms.ts](../web/forms.ts), [web/events.ts](../web/events.ts), [web/sheet.ts](../web/sheet.ts), [web/branding.ts](../web/branding.ts) | Framework-free authoring UI, commands, grid and history |
| [web/dataEditor.ts](../web/dataEditor.ts), [web/structure.ts](../web/structure.ts), [web/clipboard.ts](../web/clipboard.ts) | Named ranges, tables, structural edits and HTML or TSV paste |
| [web/shared.ts](../web/shared.ts) | Shared format types, sheet renderer, WASM adapter and single-file publisher |
| [web/player.ts](../web/player.ts) | Document lifecycle, page rendering and collection operations |
| [web/charts.ts](../web/charts.ts), [web/chartEditor.ts](../web/chartEditor.ts) | Shared chart aggregation and SVG rendering, plus Studio controls and live preview |
| [web/workflow.ts](../web/workflow.ts) | Response selection, validation, formatting, review and delivery |
| [web/workflowEditor.ts](../web/workflowEditor.ts) | Workflow authoring, project checks, button placement and destination review |
| [web/publishingEditor.ts](../web/publishingEditor.ts) | Studio-only configuration and download controls |
| [web/publishing.ts](../web/publishing.ts), [web/playerStorage.ts](../web/playerStorage.ts) | Shared publishing types, checks, local file access and save status |
| [web/published.ts](../web/published.ts) | Published player entry point, REST, private port and host command dispatch |
| [web/formspud.js](../web/formspud.js) | Separate parent-side SDK. Studio distributes the file as inert data. |
| [scripts/build.py](../scripts/build.py) | Compiles both entry points, embeds assets and notices, hashes the scripts for CSP |
| [audit](../audit) | Dependency inventory, notices and release checksums |

## Rebuild and test

The [prebuilt HTML](../dist/index.html) works without development tools. For changes, use [Rust with rustup](https://rustup.rs/), [Node.js](https://nodejs.org/) with npm and [Python](https://www.python.org/) 3.11 or later. From the repository root run the following commands.

```sh
rustup target add wasm32-unknown-unknown
npm ci --ignore-scripts
python3 scripts/build.py
node tests/hosting.mjs
cargo test --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
```

For the optional integration suite, put playwright-core 1.62.1 on the Node module path and set CHROME to the local Chrome executable if it differs from /usr/bin/google-chrome. Run `node tests/browser.cjs`. It runs offline, exercises the UI and saves disposable output under build/test. The test harness uses a separate, automated Chrome session. Only use it with the project's own test fixtures.

Run `node tests/data.cjs` to cover bidirectional and multi-criteria lookups, named ranges, structural edits, synthetic spreadsheet clipboard payloads, cycles, version checks and offline publication.

Run `node tests/collections.cjs` for option formulas, empty lists, collection simulations, per-entry calculations, cards, choice policies and offline publication.

Run `node tests/charts.cjs` for offline checks of the chart editor, source selection, grouped calculations, optional chart defaults, responsive rendering, saved JSON and published HTML.

Run `node tests/workflows.cjs` with the same tools for workflow testing. It starts temporary loopback receivers, tests downloaded and locally hosted HTML, and checks confirmation, request contents and failure behavior. It does not launch an email app.

Run `node tests/launch.cjs` to serve the staged site on a temporary loopback port, exercise all templates, check browser recovery, test the offline gallery and verify background image round trips.

Run `node tests/integration.cjs` to publish from offline Studio, verify isolation and run the account, conflict, SDK and autosave scenarios. Test accounts and their data live in memory until the example server shuts down.

Run `node tests/webmcp.cjs` for the Chrome experimental interface, the draft registration contract and unsupported browsers. The test prints a skip when the native legacy API is unavailable. See the [WebMCP guide](webmcp.md) for browser setup, permissions and a sample batch.

### Keep the entry points separate

Studio includes [the WebMCP adapter](../web/webmcp.ts), [tool registry](../web/agentTools.ts) and [batch editor](../web/authoring.ts) through the Studio list in `scripts/build.py`. Keep model tools and editor permissions out of the shared renderer. The production player includes only the shared sources and `published.ts`. Studio packages the player shell as base64 data for export. It does not execute that shell in a preview or install its listeners. The host SDK lives on the embedding website. Avoid sharing a message bus, authorization or a generic method dispatcher across those boundaries. Update the executable-script assertions in `tests/hosting.mjs` whenever you add an entry point.

### Check a release

The release build [remaps Rust source paths](https://doc.rust-lang.org/rustc/remap-source-paths.html) for the workspace, home directory, Cargo registry and toolchain. It rejects WebAssembly that still contains a known local prefix before packaging Studio and the example apps. `node tests/hosting.mjs` verifies the distributed engine bytes, robots.txt, redirects and embedding headers. Older downloaded HTML files keep their original embedded engines. Republish from the editable project to update them.

Run `sha256sum -c audit/SHA256SUMS` from the repository root after building. The manifest includes the generated site ZIP, which Git ignores. Rebuilding with different compiler or compression versions can change the outputs. The [audit log](../audit/README.md) records the release tools and dependency licenses.


## Versioning

Follow the [compatibility policy](guide.md#limits-and-compatibility). Keep package.json, package-lock.json, the Rust package versions, Cargo.lock and the release string in web/shared.ts synchronized. The build checks the software versions and requires versioned catalog projects. Preserve fixtures from 1.0.0 when introducing a new minor version. Test opening them and saving a compatible document. A future incompatible format needs an explicit migration path from this baseline. Template catalog revisions and the author-controlled data version are separate counters.
