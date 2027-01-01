# Embed a FormSpud app

FormSpud 1.2 adds two optional ways for a published calculator to reopen a customer's work. The HTML stays static. You provide the account system and storage. A simple embed with local file saving needs neither.

| Choose in Studio → Publishing | Use it when | Host provides |
| --- | --- | --- |
| **Local files** (default) | Anyone can download the app and work offline. | A file or a static web server |
| **Website API** | The calculator should load and save one document for the signed-in user. | One same-origin GET and PUT endpoint |
| **Parent app** | A website or embedded webview already handles persistence, navigation or profile data. | An iframe, the small browser SDK and host callbacks |

**Studio has no player endpoint.** Preview and template trials stay local. A published app has no Studio commands or model tools. Only Parent app listens for a connection. Website API and Local files ignore parent commands. Changing presentation alone never enables a connection.

## Try two accounts locally

1. From a built checkout, run `node examples/integration/server.cjs`. If needed, first run `python3 scripts/build.py` with the [build tools](https://github.com/Hotrhodium/FormSpud/blob/main/docs/development.md) installed.
2. Open `http://127.0.0.1:8788/`. Sign in as Alex with the generated password in the terminal. Change the number of copies, add a second book and save.
3. Sign out, then sign in as Sam. Sam starts with the sample print run. Sign back in as Alex to reopen the two books. Save different edits in two tabs to see conflict handling.
4. To edit the calculator, open `examples/integration/BookROI.formspud.json` in Studio. The project uses one summary and a collection of print runs. It assumes all copies sell and excludes fixed expenses and tax. Print ROI is profit divided by total print cost, expressed as a percentage.
5. After publishing, run `node examples/integration/server.cjs "/path/to/Book ROI.html"` to test your own download. The demo validates this specific project structure. If you change its schema, update the server validator too.

The demo binds to loopback and keeps two temporary accounts and their documents in memory. Restarting clears everything. Use test data only. The demo server never ships in the static site. See the [example server](https://github.com/Hotrhodium/FormSpud/blob/main/examples/integration/server.cjs).

## Configure the player

Open **Publishing** in the Studio sidebar. Choose storage, then set the header, navigation and toolbar controls. Compact layout reduces padding and removes the viewport-height minimum. Transparent background suppresses the page picture and fill. The app name and toolbar are independent, so Save can remain visible without a title. Leave navigation enabled on multiple pages unless your host provides the controls.

Choose **Save settings**, then **Save JSON** to keep the editable project. Preview uses starting data and never contacts the storage endpoint. **Publish** asks you to review connected destinations before downloading. Upload the resulting HTML without rewriting its scripts. The page verifies them with a Content Security Policy hash.

```html
<iframe id="books" src="/tools/books.html" title="Book ROI"
        style="display:block;width:100%;height:700px;border:0"></iframe>
```

For local files and the website API this is all the embed code you need. For automatic height, choose Parent app with compact layout and connect the SDK.

Connected modes always load first. They disable Open and Save filled HTML. New and Export JSON start hidden when switching from local files. Enabling New lets a user reset the current comparison, which replaces their existing server document at the next save. Export JSON downloads a separate copy and leaves pending changes pending. Manual Save is the default. Optional autosave waits 1.2 seconds after edits. Navigation alone doesn't trigger a save. A saved document includes the selected page.

**What is shared?** Connected storage receives the entire customer document. A workflow sends selected fields separately after confirmation. Hidden cells, formulas, variable defaults, pricing tables and public destinations are readable in the HTML. Never include passwords, long-lived access tokens or trade secrets. Toolbar visibility and read-only mode affect the interface only.

## Website API contract

Use an absolute path on the calculator's own origin, such as `/api/books`. Paths cannot contain a URL, query string, fragment, escape sequences or dot segments. Use HTTPS in production. HTTP is supported only on localhost, 127.0.0.1 and [::1] for development. Opening a connected file from disk does not initiate authenticated requests.

Use your site's session cookie. The player sends same-origin requests with redirects disabled, a 20-second timeout and no browser cache. Serve the app with a response header such as `Content-Security-Policy: frame-ancestors 'self'`. Limit access to the HTML too if you intend it for members only. The server must authorize the data independently on every request.

### Startup

```http
GET /api/books HTTP/1.1
Accept: application/json
```

| Result | Required response |
| --- | --- |
| Existing document | `200`, `Content-Type: application/json`, `FormSpud-Scope`, a strong `ETag` and the raw document JSON |
| Signed-in customer has no document | `204`, `FormSpud-Scope` and no body |
| Missing session or permission | `401` or `403` |
| Other status, bad document, redirect or network error | Loading stops and offers retry. No blank document is saved. |

Return `Cache-Control: no-store` on **every** API response, including errors. Exclude these routes from CDN and service-worker caching.

`FormSpud-Scope` is an opaque identifier bound by the server to the authenticated owner and workspace. Use 1–200 letters, digits, underscores or hyphens. Keep it stable across reloads for that owner. It is a consistency check, never a credential. Verify it against the current session on every PUT, including the first one. This prevents an old tab saving Alex's work into Sam's account after a sign-in change. On sign-out or account switch, remove the iframe and clear in-memory data in your host as well.

### Save

```http
PUT /api/books HTTP/1.1
Content-Type: application/json
FormSpud-Scope: owner_8af45
If-Match: "revision-12"

<the complete document JSON>
```

For first creation the player sends `If-None-Match: *` instead of `If-Match`. Check the condition and write in one database transaction. Reject stale revisions or conflicting creates with `412`. Return `200`, `201` or `204` and a fresh strong, quoted `ETag` after committing the submitted representation. Use a short opaque revision such as `"revision-13"`. Avoid weak tags starting with `W/`. Store the submitted document as received. A missing tag leaves the player unable to confirm a save.

The server decides which row to access from the session, workspace and configured calculator. Never allow a client-supplied owner or document UUID to grant access. Validate the request origin and apply your framework's CSRF defenses. Require JSON, reject unexpected origins and avoid permissive CORS. If your app needs custom auth headers or a per-request CSRF token, use Parent app and your existing HTTP client.

On conflicts or other failures, edits remain in the player. Automatic retries stop. **Retry save** uses the same scope and precondition, with no forced overwrite. Compare the latest copy before reloading. Enabling Export JSON gives users a way to recover their draft. A lost response can mean that the server already committed a write. A subsequent conflict is intentional.

### Document format

The body is the customer's existing FormSpud data JSON, without an envelope or project definition. You can inspect it using **Export JSON** in a local copy. This sketch uses placeholder UUIDs.

```json
{
  "format": 1,
  "formspudVersion": "1.2.0",
  "projectId": "<calculator UUID>",
  "version": 1,
  "id": "<document UUID>",
  "pageId": "<page UUID>",
  "instances": [
    {
      "slotId": "<slot UUID>",
      "schemaId": "<schema UUID>",
      "id": "<instance UUID>",
      "values": { "<cell UUID>": 1000 }
    }
  ]
}
```

Connected documents have a 4 MiB limit and at most 500 instances. Validate project ID, data version, slot membership, unique IDs, editable fields, types, sizes and business constraints on the server. Saved inputs can be strings, finite numbers or booleans. Empty string represents a blank. Formulas recalculate on load. Saving drafts does not require every required input to be complete. Recompute authoritative prices, permissions or billable quantities on the server.

The app checks software compatibility (`formspudVersion`), project identity and the author's exact data `version`. A server `ETag` tracks changes to one customer's document separately. Keep old apps available or migrate saved records before deploying an incompatible project. Never treat an incompatible document as empty.

## Parent app SDK

Choose **Parent app**. Supply the exact origin of the parent, such as `https://books.example`, including any non-default port. The player may live at a different trusted HTTPS origin. Restrict the player response with `Content-Security-Policy: frame-ancestors https://books.example` and set the host's `frame-src` policy accordingly. In a native app, use a trusted webview hosting an HTTPS parent page and iframe. File URLs, opaque origins and native message bridges are outside this protocol.

**API guide (.md)** and **Browser SDK (.js)** in Publishing work offline. Save `formspud.js` beside your host page or copy `web/formspud.js` from source. The static site also serves it at `/downloads/formspud.js`. Load the script only in the parent application.

The following example uses the Book ROI project. Switch to Parent app, enable compact layout, and add these mappings in **Named inputs and outputs**. A mapped source stays linked by UUID even if its label changes. API names are case sensitive.

| API name | Source | Behavior |
| --- | --- | --- |
| `Publisher` | Profile · Publisher | Overrides a scalar variable for the current session. Keep using the ordinary variable in formulas. |
| `Scenario` | Input · Book ROI / 1 Summary · Scenario | Reads or writes a document cell. |
| `TotalProfit` | Output · Book ROI / 1 Summary · TotalProfit | Reads a calculated value. |

Profile values have to match the variable's type (text or number). They are excluded from the saved document. Use an input cell to preserve a historical value. Named cells must belong to a single schema slot. For a collection, expose a summary cell or a global calculation. **The trusted parent has access to the full document regardless of these names.**

Publish to `/tools/books.html`. Add the iframe above to your website and place the following script after it. Replace `mySite` with your own authenticated client. Have that client enforce ownership, concurrency and failed-save handling as described above.

```html
<script src="/formspud.js"></script>
<script>
  const app = FormSpud.connect('#books', {
    projectId: '8e0eb833-7449-4924-8d88-05d087ece8d6',
    inputs: { Publisher: 'Small Press' },
    async load() {
      // Return a document or null for a confirmed new record.
      // Throw on failure so the player never opens a blank replacement.
      return await mySite.loadBookComparison();
    },
    async save(document) {
      await mySite.saveBookComparison(document);
      return true; // acknowledge only after the server commits
    }
  });

  app.on('error', message => console.error(message));
  app.ready.then(async () => {
    console.log(await app.getOutput('TotalProfit'));
  }).catch(error => console.error(error));
</script>
```

Use the project ID displayed in your own Publishing settings. Each template copy has its own ID. `connect` takes a mounted iframe element or selector. The SDK pins the frame origin from its `src` and uses a private MessageChannel. The player accepts one connection from its direct parent after checking the configured origin, protocol, project ID and request shape. It ignores other windows. Use trusted URLs without redirects. Do not host untrusted scripts on either origin.

### SDK reference

`connect` returns immediately. `app.ready` is a promise for `{ projectId, version, pages: [{id, name}] }`. Connect promptly after mounting. The player waits 20 seconds for a parent and 30 seconds for initialization. Callbacks should complete within 30 seconds. The SDK waits up to 45 seconds for startup and 35 seconds per command. A new frame navigation needs a new connection. Destroy the old iframe and connection together.

- `load` is optional. Omitting it starts fresh. Returning `undefined` or throwing fails initialization.
- `save` must resolve to `true` for success. A rejection, any other value or timeout keeps edits unsaved. A missing save callback is allowed only with `readOnly: true`.
- `inputs` supplies initial profile values. `autoHeight` defaults to true. Use `autoHeight: false` to control height yourself.
- `readOnly` disables edits, collection changes, workflow actions and saving. Your server must enforce permissions.

Commands return promises and wait for initialization.

| Call | Result |
| --- | --- |
| `getDocument()` | A snapshot including all saved inputs and page selection. |
| `load(doc, options?)` | Validate and replace the current document. Marks it clean. |
| `reset(options?)` | Start a fresh document. Marks it changed. |
| `save()` | Ask the host to commit a snapshot. Concurrent requests reject. |
| `getValue(name)` | Read an exposed input cell or output. |
| `setValue(name, value)` | Set one exposed, visible, enabled, editable input. |
| `getOutput(name)` | Read an exposed output, returning its raw value. |
| `setInputs(map)` | Replace selected session variables and recalculate. |
| `validate()` | Return `{ valid, invalid, errors }` for the current document. |
| `goToPage(pageId)` | Navigate using a page UUID from `ready`. |
| `setReadOnly(boolean)` | Switch UI mode while clean and idle. |

Load and reset reject during a save or when changes would be lost. Only use `{ discard: true }` after confirming the user wants to abandon unsaved work. `app.on(name, callback)` returns an unsubscribe function. `app.disconnect()` closes the port and rejects pending commands. Disconnecting cannot cancel a write already received by your server.

| Event | Payload |
| --- | --- |
| `ready` | Same metadata as the ready promise |
| `change` | `{ revision }` after an edit, independent of the server ETag |
| `inputsChanged` | Names of updated profile values |
| `pageChange` | Page UUID |
| `resize` | Content height in pixels |
| `save` | `{ id }` for a pending host save. Use the save callback to persist data. |
| `saved` | `{ revision, dirty }`. Later edits can still be pending. |
| `error` | Connection or save error message. Handle rejected commands too. |

See [MDN on target origins](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage), [HTTP preconditions](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/If-Match), [OWASP authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and [CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) for implementation guidance.
