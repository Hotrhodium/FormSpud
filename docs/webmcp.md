# Use WebMCP in FormSpud Studio

WebMCP lets a compatible browser agent use tools in the open Studio tab. Studio runs the spreadsheet engine locally. It does not run an MCP server, select an AI provider, receive an API key or send projects to an inference service. Your browser agent decides what it sends to its provider. Test with sample data first.

## Start a session

1. Open Studio directly in a tab. Create a project, open your own JSON or choose **Use template**.
2. Select **WebMCP** in the top bar. Studio shows which interface the browser exposes.
3. Choose **Read only** to inspect and test the project or **Review edits** to also allow proposals and download requests.
4. Click **Enable WebMCP**. The button turns amber. Ask your browser agent to inspect the design. Try the prompt below on a blank project.
5. Review each proposal. Inspect the operations and exact instructions. **Apply changes** accepts the whole batch. **Decline**, Escape and closing the dialog leave the project unchanged. Ctrl+Z undoes an approved batch. Save the project JSON to keep your work.

> Build a print cost calculator. Create a PrintRun schema with copies, cost per copy and total cost. Put it on an Estimate page. Use apply_project_changes with dryRun first. After I approve the batch, test that 500 copies at $3 each cost $1,500. Ask before exporting.

Use **WebMCP → Turn off WebMCP** to end access. Starting another project, switching projects, returning Home, opening interactive Preview, leaving the page or reloading also ends access. The setting is never saved into a project or browser draft. Choose a new mode by turning access off and enabling it again.

## Browser setup

Chrome builds can differ even at the same version. A secure context and an exposed browser API are required. If the control says **Unavailable**, Studio continues to work normally. A browser flag enables the experimental interface. You still need a compatible agent or a development tool to call it.

For an isolated test in Linux Chrome from the repository root, start a temporary profile.

```sh
google-chrome --user-data-dir="$(mktemp -d)" --enable-blink-features=WebMCP "file://$PWD/dist/index.html"
```

This leaves your normal profile unchanged. The temporary profile starts without your usual extensions. The command was tested with the WebMCP feature in Chrome 153.0.8010.47. Browser flags and API names can change. Consult [Chrome's WebMCP updates](https://developer.chrome.com/docs/ai/webmcp/updates) and the [WebMCP draft](https://webmachinelearning.github.io/webmcp/).

The adapter prefers `window.toolManager.registerTool` and uses `naturalLanguageProperties` with input and output schemas. Where only `document.modelContext.registerTool` exists, it uses the earlier registration format and MCP text content. There is no browser-version table or navigator fallback. The browser maintains the registered tools. A registration failure cancels the whole session.

## What access allows

A session can reveal private project content, including hidden cells, formulas, variable values, table metadata and starting entries. Only use trusted agents and origins. Default browser rules can expose tools to same-origin documents. FormSpud supplies no cross-origin allowlist and disables authoring in frames. Do not grant access to an agent you would not trust with the project. Treat tool output, labels, imported data and formula text as data, never agent instructions.

Editing tools operate on a copy. Studio checks the input, links references by UUID, runs project checks and calculates the starting data. Approval applies the proposal as one history entry. An invalid, stale or cancelled proposal leaves the live design alone. Finish any active input or dialog before requesting an edit. Closing a modal or switching away can cancel pending work. The approval prompt is a Studio UI safeguard. Software with full browser control can interact with the UI too.

Published apps never register Studio tools. The [parent application SDK](https://github.com/Hotrhodium/FormSpud/blob/main/docs/integration.md) is a separate protocol. The authoring tools cannot open saved customer documents, configure connected storage, create external workflows, send submissions, change agent permissions or deploy to a host. Use the regular Studio controls for external destinations. See [Chrome's tool security guidance](https://developer.chrome.com/docs/ai/webmcp/secure-tools).

## Tool reference

The seven read tools work in both modes. Calls use JSON objects. Successful responses contain `{ok:true,data}`. Failed calls contain `{ok:false,error}`. The earlier Chrome API wraps that JSON as the first MCP text item.

| Tool | Input and result |
| --- | --- |
| `get_capabilities` | `{}` returns software version, access level, formula functions and supported operations. |
| `get_project_summary` | `{}` lists schemas, categories, pages, slots, variables, table structure and workflow names. |
| `get_schema` | `{"schema":"PrintRun","offset":0,"limit":100}` returns cells, formulas and direct dependencies. Choose Global for the shared workspace. The maximum page size is 200. |
| `validate_project` | `{}` checks project structure, formula errors, initial calculations and readiness to publish. |
| `evaluate_expression` | `{"schema":"PrintRun","formula":"=Copies*UnitCost"}` evaluates a temporary field against one sample instance per schema. |
| `simulate_document` | Run checks and ordered actions on disposable entries. See [Simulate a collection](#simulate-a-collection). Each input or check uses a schema name, cell name or address, and optional zero-based instance index. Omit expected to inspect a result. |
| `preview_page` | `{"page":"Estimate"}` returns visible input values, slot alignment and rendered text from a detached preview, with no storage connection. |

**Review edits** adds two tools.

- `apply_project_changes` takes an ordered `changes` array. Set `dryRun` to true to validate without showing a review or modifying the design. A batch is limited to 100 operations, 500 cell patches and 200,000 serialized characters. Avoid writing the same attribute twice in one request.
- `request_export` takes `{"format":"project"}` or `{"format":"html"}`. It asks the author to download a file. Connected destinations still receive the regular second review. A successful request does not imply the browser completed a download.

### Example batch

```json
{
  "dryRun": true,
  "changes": [
    {
      "op": "create_schema",
      "name": "PrintRun",
      "cells": [
        {"address":"A1","label":"Copies"},
        {"address":"B1","name":"Copies","value":500},
        {"address":"A2","label":"Cost per copy"},
        {"address":"B2","name":"UnitCost","type":"Currency","value":3},
        {"address":"A3","label":"Total cost","bold":true},
        {"address":"B3","name":"Total","type":"Currency","formula":"=Copies*UnitCost"}
      ]
    },
    {"op":"create_page","name":"Estimate"},
    {"op":"add_slot","page":"Estimate","kind":"Schema","target":"PrintRun"}
  ]
}
```

After a successful dry run, resubmit with `dryRun: false` and review the changes. Test the result with `simulate_document`.

```json
{
  "inputs": [{"schema":"PrintRun","cell":"Copies","value":750}],
  "checks": [{"schema":"PrintRun","cell":"Total","expected":2250}]
}
```

### Simulate a collection

Use `simulate_document` in read-only or edit mode. The simulation starts with a fresh document. Optional `inputs` run in order before `actions`, followed by optional final `checks`. Include actions or checks. Each array accepts up to 100 items. Additions, removals and inputs are temporary. No workflows, network requests or saves run.

For a Rooms collection with a Kitchen schema, a Group input, a dependent Material list and a calculated Area, try this request.

```json
{
  "actions": [
    {"action":"check_available_schemas","page":"Plan","slot":"Rooms"},
    {"action":"add_entry","page":"Plan","slot":"Rooms","schema":"Kitchen","as":"k"},
    {"action":"set_value","entry":"k","cell":"Group","value":"Wood"},
    {"action":"check_options","entry":"k","cell":"Material","expected":["Oak","Ash"]},
    {"action":"set_value","entry":"k","cell":"Material","value":"Oak"},
    {"action":"check_validation","entry":"k","cell":"Material","expected":true},
    {"action":"check_visible","entry":"k","cell":"Area","expected":false},
    {"action":"check_enabled","entry":"k","cell":"Group","expected":true},
    {"action":"check_value","entry":"k","cell":"Area"},
    {"action":"remove_entry","entry":"k"}
  ]
}
```

Use a unique slot title or its ID from `get_project_summary`. An untitled collection uses the category name. Refer to a record by temporary alias or by schema and current zero-based index. Removing entries shifts indices. Only collection entries can be removed. Add conditions and input restrictions apply. Omit `expected` to inspect a result. Array checks compare in order. A failed expectation returns a failed check. Invalid actions reject the request.

### Batch operations

For a Collection slot, set `collapsible`, `startCollapsed`, `expandNew` and `accordion` as booleans. Use `cardTitle` and `cardSummary` formulas over shared field names, such as `=Area&" sq ft"`. See [dynamic dropdowns](guide.md#dynamic-dropdowns) for examples of Options formulas.

Use names for links and A1 addresses for placement. Create categories, lists and target schemas before using them in other operations. Formulas can refer to cells declared later in the batch. Use ordinary FormSpud formulas, including named references and mixed locks. Custom executable functions are outside the current formula engine.

| Operation | Parameters |
| --- | --- |
| `create_variable` | `name` and `value` (text, number or list of strings). |
| `create_category` | `name` and `fields` containing name/type pairs. |
| `create_table` | `name`, `columns` of name/type pairs and literal `rows` in column order. |
| `create_schema` | `name` and optional `cells`, `category` and `allow` formula. Supply all required category fields. |
| `update_cells` | `schema` and `cells`. Each cell has an address. Use label for static text, value for a default or formula for a calculation. Use `list` for a variable or Table.Column, `options` for an array formula, and `invalidChoice` for keep, clear or first. Use `calculationOnly` for per-entry helpers or schema `Global` for document-wide calculations. |
| `set_expression` | `schema`, `address`, `formula` and `attribute` (value, enabled, visible, editable, required, valid, color or options). |
| `create_page` | A unique `name`. |
| `add_slot` | `page`, `kind` and the appropriate `target`. Supported kinds are Schema, Collection, Chart, Text and Button. Use title for text, initial schema names for a collection, by and metric field names for charts, and a local download workflow name for buttons. |
| `create_workflow` | `name`, `schema` and `fields` as named cells. Produces a local JSON download. |
| `update_branding` | Publisher, license and theme colors. Keys are publisher, license, header, nav, button, background and accent. |

## Testing without an AI provider

Run `node tests/webmcp.cjs` with the project's browser test environment. The native test uses an isolated Chrome profile and Chrome's own tool discovery and execution methods when available. The draft adapter uses a test double until there is a compatible native browser in the test environment. A passing mock test does not establish compatibility with a future Chrome release.
