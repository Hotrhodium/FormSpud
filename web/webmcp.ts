// Only compiled into Studio. Select by capability, never by browser version.
const studioMcp = (() => {
  type Access = {
    id: string;
    controller: AbortController;
    edit: boolean;
    ready: boolean;
    tools: StudioTool[];
  };
  type Registration = {
    registerTool: (tool: object, options?: { signal: AbortSignal }) => Promise<void> | void;
  };
  let access: Access | undefined;
  function browserApi() {
    if (!window.isSecureContext || window.top !== window) return;
    const manager = (window as Window & { toolManager?: Registration }).toolManager;
    const legacy = (document as Document & { modelContext?: Registration }).modelContext;
    if (typeof manager?.registerTool === 'function') return { manager, modern: true };
    if (typeof legacy?.registerTool === 'function') return { manager: legacy, modern: false };
  }
  function available(session: Access) {
    return (
      session === access &&
      !session.controller.signal.aborted &&
      session.ready &&
      session.id === p.id &&
      !root.hidden &&
      !viewing &&
      window.top === window
    );
  }
  function stop() {
    const previous = access;
    access = undefined;
    previous?.controller.abort();
    paint();
  }
  function paint() {
    const button = $('[data-act=webmcp]', root);
    if (button) {
      button.classList.toggle('connected', !!access);
      button.setAttribute('aria-pressed', String(!!access));
      button.title = access
        ? access.edit
          ? 'WebMCP · Review edits'
          : 'WebMCP · Read only'
        : 'WebMCP agent access';
    }
  }
  function review(
    session: Access,
    title: string,
    body: string,
    label: string,
    signal?: AbortSignal,
  ) {
    const before = JSON.stringify(p);
    const modal = $<HTMLDialogElement>('#dialog');
    return new Promise<void>((resolve, reject) => {
      dialog(
        title,
        `<section class="mcp-review"><p class="mcp-caption">WebMCP request · ${esc(p.name)}</p>
        ${body}<footer>${btn('declineMcp', 'Decline', '', 'outline')}${btn('approveMcp', label, 'check', 'primary')}</footer></section>`,
      );
      const approve = $('button[data-act=approveMcp]', modal);
      const decline = $('button[data-act=declineMcp]', modal);
      const abort = () => finish(false);
      const onClose = () => {
        if (!modal.open || !approve.isConnected) abort();
      };
      function finish(yes: boolean) {
        modal.removeEventListener('close', onClose);
        session.controller.signal.removeEventListener('abort', abort);
        signal?.removeEventListener('abort', abort);
        if (approve.isConnected && modal.open) modal.close();
        if (!yes || !available(session) || signal?.aborted)
          return reject(Error('Request cancelled.'));
        if (before !== JSON.stringify(p))
          return reject(Error('Project changed. Review a new proposal.'));
        resolve();
      }
      session.controller.signal.addEventListener('abort', abort, { once: true });
      signal?.addEventListener('abort', abort, { once: true });
      modal.addEventListener('close', onClose);
      decline.onclick = abort;
      approve.onclick = (e) => {
        if (e.isTrusted) finish(true);
      };
      decline.focus();
    });
  }
  async function invoke(session: Access, tool: StudioTool, args: any, signal?: AbortSignal) {
    if (!available(session) || signal?.aborted) throw Error('This project session is inactive.');
    if ($<HTMLDialogElement>('#dialog').open)
      throw Error('Finish the current Studio dialog first.');
    if (
      tool.effect &&
      document.activeElement?.matches('input,textarea,select,[contenteditable=true]')
    )
      throw Error('Finish the active editor field first.');
    if (JSON.stringify(args ?? {}).length > 200000) throw Error('Use a smaller request.');
    checkAgentArgs(tool.inputSchema, args);
    const result = tool.read(p, args);
    if (!tool.effect) return result;
    if (!session.edit) throw Error('Read-only session.');
    if (tool.effect === 'edit') {
      const { draft, summary, focus, count } = result as ReturnType<typeof agentCandidate>;
      if (args.dryRun) return { dryRun: true, summary, count };
      if (JSON.stringify(draft) === JSON.stringify(p)) throw Error('No changes to apply.');
      await review(
        session,
        'Review project changes',
        `<h3>${summary.length} ${summary.length === 1 ? 'operation' : 'operations'}${count ? ' · ' + count + (count === 1 ? ' cell edit' : ' cell edits') : ''}</h3>
         <p>These edits can replace existing values and formulas. You can undo the batch in one step.</p>
         <ol>${summary.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
         <details open><summary>Exact instructions</summary><pre>${esc(JSON.stringify(args.changes, null, 2))}</pre></details>`,
        'Apply changes',
        signal,
      );
      if (!available(session) || signal?.aborted) throw Error('Request cancelled.');
      mutate(() => {
        p = draft;
      });
      clearCopy();
      headerSelection = undefined;
      if (focus) {
        section = focus === p.global.id ? 'Global Workspace' : 'Schemas';
        if (section === 'Schemas') sid = focus;
        selectAt(0, 0);
      } else if (args.changes.some((a: any) => ['create_page', 'add_slot'].includes(a.op)))
        section = 'Pages';
      render(true);
      notify('WebMCP changes applied. Undo with Ctrl+Z.');
      return { applied: true, summary, count };
    }
    const html = result === 'html';
    await review(
      session,
      'Review download',
      `<p>${html ? 'Download a published HTML application containing the project formulas, hidden cells and starting values. Connected destinations require a second review.' : 'Download a copy of the full editable project, including formulas, hidden cells and configured destinations.'}</p>`,
      html ? 'Continue to publish' : 'Download project',
      signal,
    );
    if (!available(session) || signal?.aborted) throw Error('Request cancelled.');
    await execute(html ? 'publish' : 'save');
    return {
      requested: true,
      format: result,
      awaitingDestinationReview: $<HTMLDialogElement>('#dialog').open,
    };
  }
  async function enable(edit: boolean) {
    const api = browserApi();
    if (!api || root.hidden || viewing) return;
    stop();
    const session: Access = {
      id: p.id,
      controller: new AbortController(),
      edit,
      ready: false,
      tools: studioTools(edit),
    };
    access = session;
    const { signal } = session.controller;
    const { manager, modern } = api;
    try {
      for (const tool of session.tools) {
        if (signal.aborted) return;
        const { name, description, inputSchema } = tool;
        const execute = async (args: unknown, context?: { signal?: AbortSignal }) => {
          let reply;
          try {
            const data = await invoke(session, tool, args, context?.signal);
            if (JSON.stringify(data).length > 150000)
              throw Error('Response too large. Request fewer entries.');
            reply = { ok: true, data };
          } catch (e: any) {
            reply = { ok: false, error: String(e.message || 'Tool failed.').slice(0, 2048) };
          }
          // Legacy Chrome expects an MCP content envelope. The draft takes a JSON object.
          if (modern) return reply;
          return { isError: !reply.ok, content: [{ type: 'text', text: JSON.stringify(reply) }] };
        };
        const outputSchema = {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            data: { type: 'object' },
            error: { type: 'string' },
          },
          required: ['ok'],
        };
        const definition = modern
          ? {
              name,
              execute,
              signal,
              exposedToOrigins: [],
              composedUnderAncestorOrigins: [],
              naturalLanguageProperties: {
                description,
                inputSchema,
                outputSchema,
                annotations: {
                  effectHint: tool.effect ? 'consequential' : 'none',
                  outputTrustHint: 'untrusted',
                  audienceHint: 'developer',
                },
              },
            }
          : {
              name,
              description,
              inputSchema,
              execute,
              annotations: { readOnlyHint: !tool.effect, consequentialHint: !!tool.effect },
            };
        // The origin-trial surface and earlier drafts take the signal in options.
        await manager.registerTool(definition, { signal });
      }
      if (access !== session) return;
      session.ready = true;
      paint();
      notify('WebMCP enabled for this project.');
    } catch (e: any) {
      if (access === session) {
        stop();
        notify('Could not enable WebMCP. ' + String(e.message || 'Registration failed.'));
      }
    }
  }
  function settings() {
    const api = browserApi();
    const active = !!access;
    const reason =
      window.top !== window
        ? 'Open Studio in its own tab to use agent tools.'
        : !window.isSecureContext
          ? 'Use HTTPS, localhost or the downloaded Studio file.'
          : 'This browser does not expose a supported WebMCP interface. In experimental Chrome builds, check chrome://flags/#enable-webmcp-testing and relaunch.';
    dialog(
      'WebMCP agent access',
      `<section class="mcp-access">
      <div class="mcp-availability"><b>${active ? 'Enabled' : api ? 'Available · Off' : 'Unavailable'}</b>
      <code>${api ? (api.modern ? 'window.toolManager' : 'document.modelContext') : ''}</code></div>
      ${
        api
          ? `<p>Allow compatible agents to inspect <b>${esc(p.name)}</b>, including hidden formulas, variables and starting values. Your agent provider may process the results. Same-origin pages may also access these tools.</p>
      <p>Access ends on Home, Preview, project switch or reload. Only enable it with an agent and browser environment you trust.</p>
      ${
        active
          ? `<h3>${access!.edit ? 'Review edits' : 'Read only'} · ${access!.tools.length} tools</h3>
        <p class="mcp-list">${access!.tools.map((t) => t.name).join(' · ')}</p>
        <footer>${btn('revokeMcp', 'Turn off WebMCP', '', 'primary')}</footer>`
          : `<label><input type="radio" name="agentMode" value="read" checked><span><b>Read only</b>Inspect the design and test sample calculations.</span></label>
        <label><input type="radio" name="agentMode" value="edit"><span><b>Review edits</b>Also allow proposals and download requests. Each requires your approval.</span></label>
        <footer>${btn('close', 'Cancel', '', 'outline')}${btn('enableMcp', 'Enable WebMCP', '', 'primary')}</footer>`
      }`
          : `<p>${esc(reason)}</p><p>Studio still works normally. No tools are registered.</p>`
      }
      ${btn('agentGuide', 'Download WebMCP guide', 'save', 'agent-guide')}
    </section>`,
    );
    const modal = $<HTMLDialogElement>('#dialog');
    $('[data-act=agentGuide]', modal).onclick = () =>
      download('FormSpud-WebMCP.md', utf.decode(decode(encoded('agent-guide'))), 'text/markdown');
    const button = $('[data-act=enableMcp],[data-act=revokeMcp]', modal);
    if (button)
      button.onclick = (e) => {
        if (!e.isTrusted) return;
        const edit = !!$('[value=edit]:checked', modal);
        modal.close();
        if (active) stop();
        else void enable(edit);
      };
  }
  window.addEventListener('pagehide', stop);
  return { stop, settings, paint };
})();
