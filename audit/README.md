# FormSpud external resource log

Initial local build, 2026-12-27 (America/Chicago). FormSpud source uses Apache-2.0. The original license text came from the system Apache-2.0 common license. The repository uses the equivalent GitHub Apache-2.0 file, which omits the initial blank line. The interface icons, mascot, example data, CSS, HTML, sheet renderer and charts are original FormSpud work. There are no downloaded fonts, images, chart libraries, spreadsheet widgets, telemetry or remote scripts. Fonts come from the browser and operating system.

## Shipped dependencies

The Rust target is wasm32-unknown-unknown. The active application graph has five third-party crates. Each offers MIT. The selected license is MIT throughout. The exact version, full declared SPDX expression, selected license, upstream repository and crates.io archive SHA-256 are recorded in [crates.json](crates.json), generated from the target tree, manifests and [Cargo.lock](../Cargo.lock). The build checks each active third-party crate before compiling and stops on an unrecognized expression or a missing MIT license file.

| Crate | Version | Role |
| --- | --- | --- |
| serde_json | 1.0.157 | JSON parsing and serialization |
| serde_core | 1.0.230 | Serialization traits |
| itoa | 1.0.19 | Integer formatting |
| memchr | 2.8.4 | Byte searches |
| zmij | 1.0.23 | Number formatting |

[NOTICES.txt](NOTICES.txt) is included in Studio and every published file, including filled copies. Find it in the project menu under About FormSpud or the player's About dialog. Rust standard library attribution uses the MIT option. The target standard library came from rustup for rustc 1.100.1 (20ddd0171). See [Rust copyright information](https://doc.rust-lang.org/std/index.html) and the toolchain's share/doc/rust/COPYRIGHT-library.html for source-level exceptions. This audit checks application dependencies and records the toolchain separately. It does not certify all sources internal to compilers, operating systems, browser binaries or standard libraries.

Cargo resolves additional entries which do not appear in the built WASM dependency tree. The current lock includes serde 1.0.230, serde_derive 1.0.230, syn 3.0.10, quote 1.0.47 and proc-macro2 1.0.107 (MIT OR Apache-2.0). It also contains unicode-ident 1.0.27, which additionally requires Unicode-3.0. That entry is **inactive** for this build. Do not enable it under the two-license policy. Check target features and actual dependencies before making changes.

## Development and verification tools

| Resource | Version used | License and origin | Distribution |
| --- | --- | --- | --- |
| [TypeScript](https://www.npmjs.com/package/typescript/v/5.9.3) | 5.9.3 | Apache-2.0, npm tarball integrity in [package-lock.json](../package-lock.json) | Build only, strict ES2022 compilation |
| [Rust and Cargo](https://www.rust-lang.org/) | 1.100.1 toolchain | MIT OR Apache-2.0 with component notices, rustup | Build and tests |
| [Node.js](https://nodejs.org/) | 24.24.0 | MIT plus bundled component notices, workstation runtime | Build and tests |
| [Python](https://www.python.org/) | 3.14.4 | PSF-2.0 and included notices, system interpreter | Local orchestration only |
| [Playwright Core](https://github.com/microsoft/playwright) | 1.62.1 | Apache-2.0, available workstation package | Optional integration test only |
| [Google Chrome](https://www.google.com/chrome/) | 153.0.8010.47 | Google Chrome terms and third-party notices, system browser | Verification environment only |
| [Prettier](https://www.npmjs.com/package/prettier/v/3.6.2) | 3.6.2 | MIT with component notices, temporary npm tarball | Formatting only |

TypeScript and Prettier tarball hashes were verified against npm registry metadata. Prettier SHA-512 in npm integrity format is `sha512-I7AIg5boAr5R0FFtJ6rCfD+LFsWHp81dolrFD8S79U9tb8Az2nGrJncnMSnys+bpQJfRUzqs9hnA81OAA3hCuQ==`. Tools are not copied into generated pages. Author-supplied images, data and project branding remain the author's responsibility.

## 2026-12-28 update

The reference picker, range clipboard, lock flags, branding editor, color controls and slot settings use existing application code and browser APIs. No new dependencies, third-party assets or licenses were added. The existing test tooling and formatter were reused. The test suite creates a local screenshot fixture for the logo upload. That fixture is not shipped in the House Estimator example. The application license entered by an author appears separately from the embedded runtime notices.

The responsive page layout and per-slot alignment update uses the same dependency set. Preview and standalone HTML were checked in offline Chrome, including project JSON round trips and narrow screens.

## 2026-12-29 update

The workflow editor, response builder, icons and Visitor Survey are original FormSpud code and data. The browser uses native Fetch, AbortController, mailto links and downloads. The optional local receiver uses the Node.js standard library and is separate from Studio and published apps. No new packages, third-party assets, services or licenses were added. The Rust crate inventory, embedded license notices and package lockfiles remain unchanged.

The workflow suite uses Playwright Core and Chrome with local synthetic data. It tests a file URL and a loopback web page, including preflight, explicit consent, HTTP failure, refusal of redirects and local recovery. Email verification covers the draft link and review UI only. No external receiver or mail service was contacted. Authors choosing to send data to a third party are responsible for reviewing that service and its terms.

## 2026-12-30 update

The launcher, original SVG illustrations, catalog, ten additional template projects and image controls are FormSpud work under Apache-2.0. No external photos, fonts, libraries, build dependencies or services were added. Uploaded pictures remain the author's responsibility. Background images use native FileReader, browser image decoding and CSS. Optional local recovery uses IndexedDB. The temporary test picture is a local browser screenshot and is excluded from distribution.

The static edition retrieves JSON from its own origin. The downloadable edition embeds the entire library. The build packages the hosted files using Python’s standard library. The launch test serves those files on loopback and also verifies the portable edition offline. The site ZIP includes only the hosted HTML, approved project data, catalog and portable Studio. The static HTML files include the existing license notices.

## 2026-12-30 Cloudflare release

Published the static site with [Wrangler 4.173.1](https://www.npmjs.com/package/wrangler/v/4.173.1) (MIT OR Apache-2.0, MIT selected). The initial CLI was already available on the workstation. The isolated follow-up installation used [pnpm 10.28.2](https://www.npmjs.com/package/pnpm/v/10.28.2) (MIT) with lifecycle scripts disabled. The pnpm tarball matched the npm registry integrity value `sha512-QYcvA3rSL3NI47Heu69+hnz9RI8nJtnPdMCPGVB8MdLI56EVJbmD/rwt9kC1Q43uYCPrsfhO1DzC1lTSvDJiZA==`. [Deployment tooling lock](wrangler-lock.yaml) records the CLI package and dependency integrity values. These development tools and their own third-party components are separate from the application. No additional code dependency was shipped to browsers.

The public ZIP includes Cloudflare header instructions alongside 15 public files. The first deployment exposed [automatic beacon injection](https://developers.cloudflare.com/web-analytics/get-started/) to browser clients. The revised deployment requests unmodified HTML using no-transform and includes explicit download headers. The production release `8a05117a-2bb6-4f24-b96c-5f4c439c0789` was verified against all 15 staged assets on both hostnames. Chrome checks included a template trial, preview, app export and byte comparison of the offline download.

## 2026-12-30 GitHub documentation

The [README banner](../docs/images/formspud.svg) reuses FormSpud’s original logo and launcher illustration with system fonts. The editor and calculator screenshots were captured locally using the House Estimator template and synthetic values in Chrome. These files add no third-party assets or runtime dependencies. The build keeps the separator above the license text so the generated files still match the deployed release.

## 2026-12-30 Chart editor

The chart editor uses original icons and inline SVG, HTML and CSS. The [screenshot](../docs/images/chart-editor.png) was captured in Chrome using the bundled House Estimator starting entries. No new third-party code, fonts, images or services were added. The offline chart tests use the existing Playwright Core and Chrome setup. The checksums below cover the rebuilt local files.

## 2026-12-30 Studio favicon

Studio embeds the existing FormSpud potato logo as a tab icon in both the hosted and offline builds. The icon uses original project artwork.

## 2026-12-30 · FormSpud 1.0.0

The table editor, global calculations, grid operations, clipboard reader and formula functions use original TypeScript and Rust with existing browser APIs. No new third-party code or assets were added. The [tables screenshot](../docs/images/tables.png) comes from the bundled House Estimator in Chrome. The data tests use synthetic HTML and text payloads with the existing Playwright Core installation. The build regenerates the MIT dependency inventory, notices and offline exports.

## FormSpud 1.1.0 · Spreadsheet paste

The compact clipboard reader uses original TypeScript and the browser paste event. The change adds no dependencies or external assets. The regression tests use synthetic examples. A separate local Chrome check replayed a user-supplied clipboard capture. The capture and recovered calculator are excluded from the repository and site.

## FormSpud 1.1.1 · Build privacy and hosting

Rust path remapping and the binary check use the existing compiler and Python standard library. The HTTP-only redirect uses an original JavaScript module with no imported code. The new crawler policy is plain text. No new external packages or artwork were added. See [hosting](../docs/hosting.md#cloudflare-deployment) for the two route configurations and [development](../docs/development.md#check-a-release) for verification steps.

## FormSpud 1.1.2 · Studio design

The navy and amber theme, [potato mascot with round glasses](../web/favicon.svg), spreadsheet illustration and repository banner are original FormSpud artwork under Apache-2.0. In the homepage illustration, the mascot holds a pencil. Studio embeds the local SVGs from `web/` in both editions. Documentation screenshots use the bundled House Estimator. No third-party fonts, illustrations, libraries or network services were added.

## FormSpud 1.2.0 · Published application integrations

The SDK, publishing panel, storage adapters, Book ROI project, loopback server and tests are original Apache-2.0 project files. No additional dependencies or external assets were introduced. Browser code uses Fetch, MessageChannel and ResizeObserver. The demo uses Node built-ins only. The SDK and Markdown guide are embedded as inert downloads in Studio. Prettier 3.6.2 was verified against the integrity value above. Documentation links to MDN and OWASP provide references only.

## FormSpud 1.3.0 · WebMCP for Studio

The adapter, validation and tool registry, review UI, tests and guide are original FormSpud work under Apache-2.0. No SDK, model, polyfill or external runtime asset was added. The browser supplies the experimental API. Interface references include the [Community Group draft](https://webmachinelearning.github.io/webmcp/), [Chrome API updates](https://developer.chrome.com/docs/ai/webmcp/updates) and [tool security guidance](https://developer.chrome.com/docs/ai/webmcp/secure-tools). Native tests used Chrome 153.0.8010.47 with WebMCP enabled. The newer ToolManager contract was simulated. The existing audited Prettier and browser test tools were reused.

## FormSpud 1.4.0 · Dropdowns and collections

The list evaluator, numeric functions, card controls, collection simulations and flooring test fixture are original FormSpud work under Apache-2.0. No external assets or dependencies were added. The build and tests reuse the existing Rust, TypeScript, Prettier and Chrome tooling.

## Rechecking

1. Inspect the lockfiles and compare `cargo tree --locked --target wasm32-unknown-unknown` with the previous release.
2. Run `python3 scripts/build.py`. Review changes to the generated crate inventory and notices. Review any npm or external asset additions by hand before distribution.
3. Run the tests in the [development guide](../docs/development.md#rebuild-and-test). The original browser suite runs offline. The workflow suite uses temporary local receivers. The launch suite checks the catalog on loopback and offline. The build regenerates examples/HouseEstimator.html and examples/Survey.html from the matching original projects.
4. From the workspace root verify the recorded release with `sha256sum -c audit/SHA256SUMS`. Refresh this manifest after reviewing intentional changes.
