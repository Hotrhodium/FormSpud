# Contributing to FormSpud

[Try Studio](https://formspud.com/) · [Browse issues](https://github.com/Hotrhodium/FormSpud/issues) · [Build and test](docs/development.md#rebuild-and-test)

## Report a problem

Tell us which browser you used, whether you opened a local file or the hosted site, and what you did just before the problem appeared. Include the expected and actual result. For a calculation issue, a few cell values and the formula often suffice.

Use synthetic data. A filled HTML file can contain private answers, even if the form hides them. Remove credentials, webhook secrets and personal information from examples and screenshots.

## Share a template

A useful template solves one task and makes the technique easy to discover. Give active cells meaningful names, use sample data and try the result in Preview. Include only images or other assets you have permission to distribute under the project's license.

Follow [Add a template](docs/hosting.md#add-a-template) to save the project JSON and add it to the catalog. Keep library workflows on local downloads. In your pull request, describe one action a visitor can take and the result they should see.

## Change Studio or the player

1. Fork the repository, create a branch and follow the [development guide](docs/development.md).
2. Edit the sources in [web](web), [crates](crates) or [scripts](scripts). The build generates the HTML in [dist](dist) and [examples](examples).
3. Run the relevant tests. For a UI change, exercise the editor, Preview and a published file opened offline. For format changes, try opening an existing project and a saved document.
4. Describe the user-visible change and your test results in the pull request. Screenshots help with layout changes.

Keep the portable player self-contained. For a new shipped dependency or asset, verify MIT or Apache-2.0 licensing and record its origin, version and license in the [audit log](audit/README.md). Use the [project license](LICENSE) for contributions.

The production Wrangler configuration targets formspud.com. Local development and pull requests do not require deploying to that domain.
