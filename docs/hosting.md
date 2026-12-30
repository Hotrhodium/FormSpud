[FormSpud](../README.md) · [Open Studio](https://formspud.com/) · [Templates](../examples/README.md)

# Host FormSpud

[Build the project](development.md#rebuild-and-test) first. To host one calculator or survey, upload the HTML file from **Publish** to a static web host. The rest of this guide covers hosting the entire editor and template library.

## Serve the editor

The build produces two editions. [dist/index.html](../dist/index.html) is the portable Studio with every template embedded and network requests disabled. **build/FormSpud-site.zip** contains the static website. Its root contains index.html, examples/ and downloads/. Upload the contents to the web root, or use the ZIP with a static host that accepts archives. The staged files are in build/site/. The source archive also includes development tools and test code and should stay separate from the public site.

To try the staged website locally, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory build/site` and visit http://127.0.0.1:8080/. Use HTTPS for public hosting. Serve JSON files as application/json and preserve the script content exactly because the HTML contains a script hash. No server functions, accounts or database are required.

The hosted version loads **examples/catalog.json** on startup, with two embedded examples as a fallback. It requests selected projects from the same origin. Use **Copy link** in a trial to share a URL such as `/#try/invoice`. Download Studio retrieves the complete portable edition.

## Add a template

1. Create the project in Studio with sample data you can distribute. Remove any real personal details, unlicensed assets and external destinations. Library workflows must use local downloads.
2. Save the JSON in examples/ with a unique filename such as `roofing.formspud.json`. Add a record in [examples/catalog.json](../examples/catalog.json). Use a unique lowercase slug, a filename stem such as `roofing`, a positive integer version, a description, category, difficulty level, tags and three sample label/value pairs for the card. New cards get a default illustration.
3. Rebuild and run the launch tests. The build packages catalog entries and their JSON projects, and regenerates the two standalone examples. Increment the catalog revision when replacing a template. Existing user projects stay independent.
4. Deploy the new static files. The gallery can also pick up changes to the catalog and project JSON alone on reload. Rebuild to update the offline download and embedded fallback.

## Cloudflare deployment

**Forks should change the Worker name and routes in [wrangler.jsonc](../wrangler.jsonc) to their own domains before deploying.** The checked-in configuration targets the public FormSpud site.

The production deployment uses [wrangler.jsonc](../wrangler.jsonc) and Cloudflare Workers Static Assets. The two [routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) cover formspud.com and www.formspud.com. Keep proxied web DNS records on both names. Removing these routes can expose the previous parking origin again. The Worker has no application code, database, GitHub integration or account secrets in the project.

For a fresh checkout, install the [build prerequisites](development.md#rebuild-and-test), run `npm ci --ignore-scripts`, then authenticate with `npx wrangler@4.173.1 login` if needed. Verify the active account with `npx wrangler@4.173.1 whoami`. The following commands rebuild the site first.

| Command | Effect |
| --- | --- |
| `npm run preview:site` | Serve a local preview through Wrangler |
| `npm run deploy:check` | Validate the deployment without uploading |
| `npm run deploy` | Publish the production site to both hostnames |

The build stops if the public directory includes unexpected files. Remove stale assets there after reviewing them. The [response headers](../web/_headers) request unmodified HTML and specify a filename for the portable download. After publishing, verify both addresses, open a template and compare the Studio download with dist/index.html. Review deployments with `npx wrangler@4.173.1 deployments list`.
