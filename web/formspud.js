/* FormSpud browser SDK v1 · Apache-2.0. Include on the host page only. */
(() => {
  'use strict';
  function connect(target, options) {
    const frame = typeof target === 'string' ? document.querySelector(target) : target;
    if (!(frame instanceof HTMLIFrameElement) || !frame.contentWindow || !frame.src || frame.srcdoc)
      throw Error('Choose a mounted iframe with a published app URL.');
    const url = new URL(frame.src);
    if (
      !(
        url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      ) ||
      url.username ||
      url.password
    )
      throw Error('Use an HTTPS app URL or a loopback server.');
    const { projectId, load, save, inputs = {}, readOnly = false, autoHeight = true } = options;
    if (
      typeof readOnly !== 'boolean' ||
      (save !== undefined && typeof save !== 'function') ||
      !projectId ||
      (load !== undefined && typeof load !== 'function') ||
      (!readOnly && typeof save !== 'function')
    )
      throw Error('Specify a projectId and save callback or readOnly mode.');
    const pending = new Map(),
      listeners = new Map(),
      attempts = new Set();
    let channel,
      disposed = false,
      initialized = false,
      writing = false;
    let resolveReady, rejectReady;
    const ready = new Promise((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    const timeout = setTimeout(() => disconnect('FormSpud connection timed out.'), 45000);
    function disconnect(reason = 'FormSpud disconnected.') {
      if (disposed) return;
      disposed = true;
      clearTimeout(timeout);
      frame.removeEventListener('load', probe);
      channel?.close();
      for (const port of attempts) port.close();
      for (const task of pending.values()) {
        clearTimeout(task.timer);
        task.reject(Error(reason));
      }
      pending.clear();
      listeners.clear();
      rejectReady(Error(reason));
    }
    function on(name, fn) {
      if (typeof fn !== 'function') throw Error('Expected an event callback.');
      if (!listeners.has(name)) listeners.set(name, new Set());
      const group = listeners.get(name);
      group.add(fn);
      return () => group.delete(fn);
    }
    function emit(name, value) {
      for (const fn of listeners.get(name) || []) {
        try {
          fn(value);
        } catch (error) {
          console.error(error);
        }
      }
    }
    async function receive({ data: m }) {
      if (disposed || !m) return;
      if (m.type === 'result' && pending.has(m.id)) {
        const task = pending.get(m.id);
        if (m.error) task.reject(Error(m.error));
        else task.resolve(m.value);
      } else if (m.type === 'event') {
        if (m.event === 'ready' && !initialized) {
          clearTimeout(timeout);
          initialized = true;
          resolveReady(m.value);
        }
        if (m.event === 'resize' && autoHeight && Number.isFinite(m.value))
          frame.style.height = Math.min(100000, Math.max(1, Math.ceil(m.value))) + 'px';
        emit(m.event, m.value);
        if (m.event === 'error' && !initialized) disconnect(m.value);
      } else if (m.type === 'save' && initialized && typeof m.id === 'string') {
        if (writing || !save) {
          channel.postMessage({ type: 'ack', id: m.id, ok: false });
          return;
        }
        writing = true;
        emit('save', { id: m.id });
        let ok = false;
        try {
          ok = (await save(m.doc)) === true;
        } catch (e) {
          emit('error', e?.message || 'Host save failed.');
        } finally {
          writing = false;
        }
        if (!disposed) channel.postMessage({ type: 'ack', id: m.id, ok });
      }
    }
    function probe() {
      if (disposed) return;
      if (channel) return disconnect('Frame navigated. Connect again.');
      const { port1, port2 } = new MessageChannel();
      const nonce = crypto.randomUUID();
      attempts.add(port1);
      port1.onmessage = async ({ data: m }) => {
        if (
          disposed ||
          channel ||
          m?.type !== 'connected' ||
          m.nonce !== nonce ||
          m.projectId !== projectId
        )
          return;
        channel = port1;
        for (const port of attempts) if (port !== channel) port.close();
        attempts.clear();
        channel.onmessage = receive;
        try {
          const doc = load ? await load() : null;
          if (doc === undefined) throw Error('Return a document or null for a new document.');
          if (!disposed) channel.postMessage({ type: 'init', doc, inputs, readOnly });
        } catch (e) {
          if (!disposed) channel.postMessage({ type: 'abort' });
          emit('error', e?.message || 'Host load failed.');
          disconnect(e?.message || 'Host load failed.');
        }
      };
      frame.contentWindow.postMessage(
        {
          protocol: 'formspud.player.v1',
          type: 'connect',
          nonce,
          projectId,
        },
        url.origin,
        [port2],
      );
    }
    async function call(method, args) {
      await ready;
      if (disposed) throw Error('FormSpud disconnected.');
      if (method === 'setReadOnly' && !args[0] && !save) throw Error('No host save callback.');
      const id = crypto.randomUUID();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('FormSpud command timed out.')), 35000);
        pending.set(id, { resolve, reject, timer });
        try {
          channel.postMessage({ type: 'call', method, args, id });
        } catch (e) {
          reject(e);
        }
      }).finally(() => {
        clearTimeout(pending.get(id)?.timer);
        pending.delete(id);
      });
    }
    const api = { ready, on, disconnect };
    for (const method of [
      'getDocument',
      'load',
      'save',
      'getValue',
      'setValue',
      'getOutput',
      'setInputs',
      'goToPage',
      'validate',
      'setReadOnly',
    ])
      api[method] = (...args) => call(method, args);
    api.reset = (options) => call('reset', [null, options]);
    frame.addEventListener('load', probe);
    probe();
    return Object.freeze(api);
  }
  window.FormSpud = Object.freeze({ connect });
})();
