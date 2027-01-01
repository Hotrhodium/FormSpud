[![FormSpud — Build apps with spreadsheet skills](docs/images/formspud.svg)](https://formspud.com/)

<p align="center">
  <strong><a href="https://formspud.com/">Open Studio</a></strong> &nbsp; · &nbsp;
  <a href="https://formspud.com/downloads/FormSpud-Studio.html">Download offline Studio</a> &nbsp; · &nbsp;
  <a href="examples/README.md">Explore 12 templates</a> &nbsp; · &nbsp;
  <a href="docs/guide.md">Read the guide</a>
</p>

**FormSpud turns spreadsheet formulas and lookup tables into standalone web apps.** Build a project estimator, invoice calculator or inventory tool in a familiar grid. Publish one HTML file and send it to a customer or host it on your website. They can open it in a browser, run calculations and save their work offline.

Studio runs in your browser. You can build and publish offline, without an account or a server. Start with a blank grid or a FormSpud project. Excel and Google Sheets file import is currently unsupported.

**[FormSpud 1.0.0](docs/guide.md#limits-and-compatibility)** is the first versioned release. Explore [tables and lookups](docs/guide.md#tables-and-lookups), the [Global Workspace](docs/guide.md#global-workspace) and [spreadsheet paste](docs/guide.md#paste-from-a-spreadsheet). Start with a bundled template or a new project. Unversioned development files are unsupported.

## Try a working app

| Live demo | Try this | Editable project |
| --- | --- | --- |
| [House Estimator](https://formspud.com/#try/house-estimator) | Add a kitchen under **Rooms** and watch **Estimate** update the flooring chart. | [JSON](examples/HouseEstimator.formspud.json) |
| [Invoice Maker](https://formspud.com/#try/invoice) | Add a line item, adjust the tax rate and print the invoice. | [JSON](examples/invoice.formspud.json) |
| [Service Quote](https://formspud.com/#try/quote) | Price labor, materials and discounts for a job. | [JSON](examples/quote.formspud.json) |
| [Monthly Budget](https://formspud.com/#try/budget) | Add an expense and see how much of your income remains. | [JSON](examples/budget.formspud.json) |

[Browse all 12 templates →](examples/README.md)

## From a cell to an app

Open the [House Estimator](https://formspud.com/#try/house-estimator), choose **Use template**, then select **Kitchen** in the sidebar. Cell B8 calculates area with `=B4 * D4`. Change the length in B4 from 15 to 20 and the area changes from 180 to 240 square feet.

[![Kitchen in FormSpud Studio with the area formula selected, the grid on the left and cell properties on the right](docs/images/studio.png)](docs/guide.md#enter-formulas-and-copy-cells)

A kitchen is a reusable form, called a **schema**. The **Rooms** page lets customers add as many entries as they need. The formula `=SUM(Rooms.SqrFt)` adds the areas of every room, including rooms added after publication.

Under **Tables**, open **FlooringCosts**. Change a labor cost to update the calculated Price for that material. Each room uses the table for its flooring choices and price lookup. In **Global Workspace**, the named cell TotalSqrFt adds up the rooms for the estimate.

[![FlooringCosts with a material key and a calculated Price column](docs/images/tables.png)](docs/guide.md#tables-and-lookups)

On **Pages**, edit the chart under **Estimate** to try a donut, pie, line or vertical bar chart. The [chart guide](docs/guide.md#chart-your-data) shows how to group, sort and summarize entries.

Select **Preview** to try the app. Choose **Save JSON** to keep the editable project and **Publish** to download the customer-facing HTML. The app includes its own calculation engine and images.

[![The published House Estimator with two kitchens and a bathroom, showing 500 square feet and a flooring breakdown](docs/images/estimate.png)](https://formspud.com/#try/house-estimator)

### New in 1.4.0

Use **List → Options → ƒx** to [filter a dropdown](docs/guide.md#dynamic-dropdowns) per room or select from entries the customer added. Mark intermediate cells **Calculation only** to keep them off the grid. [Collapsible cards](docs/guide.md#collection-cards) can show a room name and calculated area even when folded.

The engine adds 13 functions including `MEDIAN`, `MINIFS`, `MAXIFS` and `CEILING`. Studio agents can [simulate a collection](docs/webmcp.md#simulate-a-collection) without changing the project.

## What to keep and what to share

| File | Purpose |
| --- | --- |
| `.formspud.json` | Keep this editable project. Reopen it in Studio to change formulas, layout or branding. |
| `.html` | Share the published app. It works as a local file or a static web page. |
| Document `.json` | Save one person's entries and reopen them in a compatible copy of the app. |

**Shared files are readable.** Hidden calculations still exist in the published HTML. **Save filled HTML** embeds the entire document, including hidden answers. Keep credentials and private keys off the page.

[Workflows](docs/workflows.md) let you select fields for a separate response. People review the answers before downloading a file, opening an email draft or sending JSON to your webhook. The included templates use local downloads.

## Build with a browser agent

Studio has optional [WebMCP tools](docs/webmcp.md) for inspecting a design, testing formulas and proposing changes. Open a project, then select **WebMCP** in a supported browser. Choose read access or review each batch before applying it. One undo restores the previous design. Published calculators contain no Studio tools.

## Embed a calculator

**Publishing** lets you choose local files, a same-origin website API or an iframe connected to your own application. Choose which buttons to show, supply profile values and read calculated outputs. Local files remain the default. Your website handles sign-in, permissions and server storage.

Read the [integration guide](docs/integration.md) or try [Book ROI](examples/integration/BookROI.formspud.json). After building, run `node examples/integration/server.cjs` to compare print runs under two temporary accounts. The server runs only on your machine.

## Run it locally

Download [offline Studio](https://formspud.com/downloads/FormSpud-Studio.html) or open [dist/index.html](dist/index.html) from a local checkout in current desktop Chrome or Edge. No installation is needed.

To build from source, install Rust with rustup, Node.js with npm, and Python 3.11 or later.

```sh
git clone https://github.com/Hotrhodium/FormSpud.git
cd FormSpud
rustup target add wasm32-unknown-unknown
npm ci --ignore-scripts
python3 scripts/build.py
```

The [Rust engine](crates/engine) runs as WebAssembly. The [TypeScript editor and player](web) share the project format and renderer. The build produces portable Studio in `dist/index.html` and a static website in `build/site/`.

## Explore and contribute

- [Studio guide](docs/guide.md) — Design a form, write formulas and [add your branding](docs/guide.md#brand-the-application).
- [Workflows and webhooks](docs/workflows.md) — Connect a button to a response and test it with a local receiver.
- [Development guide](docs/development.md) — Explore the code, run tests and verify a build.
- [Hosting guide](docs/hosting.md) — Serve your own copy or [add a template](docs/hosting.md#add-a-template).
- [Contributing](CONTRIBUTING.md) — Share a template, propose a change or [report a bug](https://github.com/Hotrhodium/FormSpud/issues/new).

FormSpud is licensed under [Apache 2.0](LICENSE). See the [dependency audit](audit/README.md) and [third-party notices](audit/NOTICES.txt).
