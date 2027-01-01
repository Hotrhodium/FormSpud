[FormSpud](../README.md) · [Open Studio](https://formspud.com/) · [Templates](../examples/README.md)

# Host FormSpud

[Build the project](development.md#rebuild-and-test) first. To host one calculator or survey, upload the HTML file from **Publish** to a static web host. The default player uses local files. For account storage, iframe configuration or the parent SDK, see [Embed a FormSpud app](integration.md). The rest of this guide covers hosting the entire editor and template library.

## Serve the editor

The build produces two editions. [dist/index.html](../dist/index.html) is the portable Studio with every template embedded and network requests disabled. **build/FormSpud-site.zip** contains the static website. Its root contains index.html, robots.txt, _headers, examples/ and downloads/. Upload the contents to the web root, or use the ZIP with a static host that accepts archives. The staged files are in build/site/. The source archive also includes development tools and test code and should stay separate from the public site.

To try the staged website locally, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory build/site` and visit http://127.0.0.1:8080/. Use HTTPS for public hosting. Serve JSON files as application/json and preserve the script content exactly because the HTML contains a script hash. No server functions, accounts or database are required.

The hosted version loads **examples/catalog.json** on startup, with two embedded examples as a fallback. It requests selected projects from the same origin. Use **Copy link** in a trial to share a URL such as `/#try/invoice`. Download Studio retrieves the complete portable edition.

## Add a template

1. Create the project in Studio with sample data you can distribute. Remove any real personal details, unlicensed assets and external destinations. Keep storage set to Local files. Library workflows must use local downloads.
2. Save the JSON in examples/ with a unique filename such as `roofing.formspud.json`. Add a record in [examples/catalog.json](../examples/catalog.json). Use a unique lowercase slug, a filename stem such as `roofing`, a positive integer version, a description, category, difficulty level, tags and three sample label/value pairs for the card. New cards get a default illustration.
3. Rebuild and run the launch tests. The build packages catalog entries and their JSON projects, and regenerates the two standalone examples. Increment the catalog revision when replacing a template. Existing user projects stay independent.
4. Deploy the new static files. The gallery can also pick up changes to the catalog and project JSON alone on reload. Rebuild to update the offline download and embedded fallback.

## Cloudflare deployment

**Forks should change both Worker names, both sets of routes and the hostname list in [the redirect handler](../scripts/https-redirect.mjs) before deploying.** The checked-in configuration targets the public FormSpud site.

- [wrangler.jsonc](../wrangler.jsonc) serves HTTPS directly through Workers Static Assets. Studio runs in the browser. The static files include [robots.txt](../web/robots.txt), which welcomes all crawlers.
- [wrangler.redirect.jsonc](../wrangler.redirect.jsonc) routes only HTTP requests on formspud.com and www.formspud.com to a small Worker. It sends a permanent 308 redirect preserving the hostname, path and query. Those requests count toward [Worker usage](https://developers.cloudflare.com/workers/platform/pricing/). HTTPS assets keep their static pricing.
- Keep proxied web DNS records on both names. Keep the [routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) scheme-specific so the handlers cannot overlap. On first setup, deploy the static site and the redirect, then verify both. Later static releases can leave the redirect in place.
- HTTPS responses request one day of [HSTS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security) per host. There is no preload or subdomain policy. To embed Studio, use `<iframe src="https://formspud.com/" title="FormSpud Studio"></iframe>`. The host page must allow the iframe and any capabilities the app uses, including downloads.

For a fresh checkout, install the [build prerequisites](development.md#rebuild-and-test), run `npm ci --ignore-scripts`, then authenticate with `npx wrangler@4.173.1 login` if needed. Verify the active account with `npx wrangler@4.173.1 whoami`. The preview and static deployment commands rebuild the site first.

| Command | Effect |
| --- | --- |
| `npm run preview:site` | Serve a local preview through Wrangler |
| `npm run deploy:check` | Validate the deployment without uploading |
| `npm run deploy` | Publish the static site to both HTTPS hostnames |
| `npm run deploy:redirect` | Install or update the HTTP redirect on both hostnames |

The build stops if the public directory includes unexpected files. Remove stale assets there after reviewing them. The [response headers](../web/_headers) request unmodified HTML and specify a filename for the portable download. After publishing, check HTTP redirection and the HTTPS response on each host. Confirm that the served robots.txt matches the intended policy because [Cloudflare can add directives](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/). Open a template and compare the Studio download with dist/index.html. Review deployments with `npx wrangler@4.173.1 deployments list`.
