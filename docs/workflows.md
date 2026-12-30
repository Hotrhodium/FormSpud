[FormSpud](../README.md) · [Open Studio](https://formspud.com/) · [Templates](../examples/README.md)

# Collect survey responses

Open the [Visitor Survey](https://formspud.com/#try/visitor-survey) and choose **Use template**. In **Preview**, pick a rating, add a comment and press **Review answers**. Check the follow-up box to include an email address. Uncheck it and the email disappears from the response. The [published survey](../examples/Survey.html) works offline and downloads JSON by default.

1. Open **Workflows** and choose **Edit** or **New workflow**. Select active cells. A workflow includes all matching instances across pages, including entries added at runtime. Rename a group or field on the right to choose its output key. Links use UUIDs so renaming a source leaves the output key intact.
2. Choose JSON or plain text and a destination. The sample uses starting values. **Preview** lets you try real answers without sending data or opening an email app.
3. Choose **Save workflow**. For a new workflow, use **Add button**, or go to **Pages → Add slot → Button**. Several buttons can run the same workflow. Use the slot editor to change the label, placement or color.
4. Choose **Publish**. Studio lists active external destinations and field mappings for review. Unplaced workflows stay in the project JSON. The published player only includes workflows attached to buttons.

| Destination | What happens after review |
| --- | --- |
| Download file | Saves a response as JSON or a text summary. |
| Email draft | Requests a draft in the user's email app using a mailto link. The workflow name is the subject. For links longer than 2,000 characters, download and attach the file instead. |
| Send webhook | Sends one JSON POST when the person filling out the form clicks **Send response**. A local download remains available. |

The player recalculates before review, checks required fields, validation rules and list membership for included answers, and skips hidden and disabled fields. Selected calculated values are included. JSON groups hold arrays of records, even for a single form. A group with no matching entries is empty. A response needs at least one visible, enabled selection. An example response looks like this.

```json
{
  "Feedback": [
    { "Experience": "Good", "Comments": "More shade please", "FollowUp": false }
  ]
}
```

**Keep the original document for editing.** Responses contain only the selected output and cannot be reopened as documents. The player's **Save**, **Export JSON** and **Save filled HTML** preserve document data including hidden answers. Filled HTML copies retain live destinations.

### Try a webhook on your machine

Run `node examples/local-receiver.cjs` from the repository root. Paste the printed URL into **Workflows → Edit → Send webhook**, save, publish and open the downloaded HTML. Review and send a synthetic answer. The [example receiver](../examples/local-receiver.cjs) prints the JSON in the terminal, stores nothing on disk and accepts up to 64 KiB per request. Press Ctrl+C to stop it. The URL changes when restarted. Loopback points to the respondent's computer, so use this only for development.

### Connect your own service

Use a public HTTPS endpoint with a plain path. The editor rejects embedded credentials, query strings and fragments. HTTP is reserved for localhost and 127.0.0.1. **Anyone can read addresses in a shared file.** Keep private keys, secret webhook URLs and mail provider credentials on your server. A public receiver can validate the response and forward it to private integrations. No FormSpud service participates.

For cross-origin requests the receiver must handle OPTIONS and allow POST with Content-Type application/json. Include the appropriate Access-Control-Allow-Origin on the preflight and actual response, including errors. A downloaded file may have the origin `null`. Other pages can share that origin. Do not rely on it or on CORS to authenticate submissions. For controlled origins, host the HTML on your own HTTPS site. Validate fields and sizes on your server, limit abuse, and plan how to handle duplicate submissions and data retention.

The browser sends no credentials or referrer and refuses redirects. Return a 2xx status to acknowledge receipt. The player ignores the response body. Timeouts after 15 seconds and other errors leave answers in place without automatic retries. A missing acknowledgment can occur after the receiver has processed the request. Offline Studio and apps without attached webhooks keep `connect-src 'none'`. Connected apps list their webhook URLs in the generated policy. Hosting policies may restrict them further.
