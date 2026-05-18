/**
 * HTML document loaded into every WebView. The inline script lazy-loads React
 * and the target library from a CDN, renders the requested component into
 * #root, and exchanges messages with the React Native host.
 *
 * The runtime can't be declared as real TS functions and stringified at run
 * time — Hermes (Expo Go's JS engine) doesn't preserve function source — so
 * it lives as a single JS block that the `render` helper splices into the
 * HTML template.
 */

function render(template: string, vars: Record<string, string>): string {
  return template.replace(/{{\s*(\w+)\s*}}/g, (_, key) => vars[key] ?? '');
}

const HTML = `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
  <style>
    html, body { margin: 0; padding: 0; background: transparent; color: #0a0a0a; }
    body { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; -webkit-font-smoothing: antialiased; }
    #root { min-height: 1px; }
    /* @pierre/diffs renders a <diffs-container> custom element with shadow DOM.
       The shadow stylesheet sets :host{display:block} but if the element is
       referenced before web-components.js registers, it falls back to inline. */
    diffs-container { display: block; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>{{ runtime }}</script>
</body>
</html>`;

const RUNTIME = `
  let reactVersion;

  const esmUrl = (spec) =>
    'https://esm.sh/' + spec + '?deps=react@' + reactVersion + ',react-dom@' + reactVersion;

  const post = (message) =>
    window.ReactNativeWebView?.postMessage(JSON.stringify(message));

  const isResizeObserverLoopError = (message) =>
    typeof message === 'string' && message.indexOf('ResizeObserver loop') !== -1;

  const reportError = (error) => {
    const message = error?.message ?? String(error);
    if (isResizeObserverLoopError(message)) return;
    post({ type: 'error', message });
  };

  window.addEventListener('error', (event) => {
    if (isResizeObserverLoopError(event.message)) { event.stopImmediatePropagation(); event.preventDefault(); return; }
    reportError(event.error ?? event.message);
  });
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason));

  // Forward in-WebView console.error to the host so library-internal errors
  // (React, Shiki, lib hydrate paths) reach the RN terminal.
  const originalConsoleError = console.error.bind(console);
  console.error = (...args) => {
    originalConsoleError(...args);
    const message = args.map(a => (a && a.stack) || (a && a.message) || String(a)).join(' ');
    if (isResizeObserverLoopError(message)) return;
    post({ type: 'error', message });
  };

  // Subsequent mounts and prop updates that re-resolve factories don't refetch.
  const moduleCache = new Map();
  const factoryCache = new Map();

  const loadModule = async (spec) => {
    if (!moduleCache.has(spec)) moduleCache.set(spec, await import(esmUrl(spec)));
    return moduleCache.get(spec);
  };

  const isFactoryDescriptor = (value) =>
    value !== null && typeof value === 'object' && typeof value.__factory === 'string';

  const resolveValue = async (value) => {
    if (Array.isArray(value)) return Promise.all(value.map(resolveValue));
    if (isFactoryDescriptor(value)) return resolveFactory(value);
    return value;
  };

  const resolveFactory = async ({ __factory: name, spec, args = [], new: useNew = false }) => {
    const resolvedArgs = await Promise.all(args.map(resolveValue));
    const cacheKey = JSON.stringify({ spec, name, args: resolvedArgs, useNew });
    if (factoryCache.has(cacheKey)) return factoryCache.get(cacheKey);
    const exported = (await loadModule(spec))[name];
    if (typeof exported !== 'function') {
      throw new Error("'" + name + "' is not exported by '" + spec + "'");
    }
    const result = useNew ? new exported(...resolvedArgs) : exported(...resolvedArgs);
    factoryCache.set(cacheKey, result);
    return result;
  };

  const resolveProps = async (rawProps) => {
    const resolved = {};
    for (const [key, value] of Object.entries(rawProps)) {
      resolved[key] = await resolveValue(value);
    }
    return resolved;
  };

  const stripFunctions = (input) =>
    JSON.parse(JSON.stringify(input, (_, v) => typeof v === 'function' ? undefined : v));

  // Owns the React root and the currently-rendered configuration. mount() runs
  // once per WebView; render() runs again on every prop update.
  class Renderer {
    React = null;
    reactRoot = null;
    resizeObserver = null;
    lastReportedHeight = 0;
    spec = '';
    componentName = '';
    wrapWith = null;
    rawProps = {};
    callbackKeys = [];

    async mount({ spec, name, wrap, props, cbs }) {
      this.spec = spec;
      this.componentName = name;
      this.wrapWith = wrap ?? null;
      this.rawProps = props ?? {};
      this.callbackKeys = cbs ?? [];

      if (!this.React) this.React = await loadModule('react@' + reactVersion);
      if (!this.reactRoot) {
        const { createRoot } = await loadModule('react-dom@' + reactVersion + '/client');
        this.reactRoot = createRoot(document.getElementById('root'));
      }
      await this.render();
      this.observeSize();
      // Fallback measure in case the observer's initial fire missed the
      // post-render layout pass (e.g. lib still hydrating asynchronously).
      requestAnimationFrame(() => this.measureAndReport());
      setTimeout(() => this.measureAndReport(), 100);
    }

    updateProps({ props, cbs }) {
      if (props) this.rawProps = props;
      if (cbs) this.callbackKeys = cbs;
    }

    async render() {
      if (!this.reactRoot) return; // mount hasn't finished yet
      const Component = (await loadModule(this.spec))[this.componentName];
      if (!Component) {
        throw new Error("'" + this.componentName + "' is not exported by '" + this.spec + "'");
      }

      const props = await resolveProps(this.rawProps);
      for (const key of this.callbackKeys) {
        props[key] = (...args) => post({ type: 'callback', key, args: stripFunctions(args) });
      }

      let element = this.React.createElement(Component, props);
      if (this.wrapWith) {
        const Wrapper = (await loadModule(this.wrapWith.spec))[this.wrapWith.name];
        if (Wrapper) element = this.React.createElement(Wrapper, this.wrapWith.props ?? {}, element);
      }
      this.reactRoot.render(element);
    }

    measureAndReport() {
      const root = document.getElementById('root');
      const height = Math.ceil(root ? root.getBoundingClientRect().height : 0);
      if (height <= 0) return;
      if (Math.abs(height - this.lastReportedHeight) < 1) return;
      this.lastReportedHeight = height;
      post({ type: 'size', height });
    }

    observeSize() {
      if (this.resizeObserver) return;
      this.resizeObserver = new ResizeObserver(() => {
        // Defer so the loop doesn't fire on the same frame as the layout change.
        requestAnimationFrame(() => this.measureAndReport());
      });
      const root = document.getElementById('root');
      if (root) this.resizeObserver.observe(root);
      this.resizeObserver.observe(document.body);
    }
  }

  const renderer = new Renderer();

  // Serialize mount + prop updates so a fast-arriving 'props' message can't
  // race against an in-flight 'mount' (which is async). Each message awaits
  // the previous one.
  let queue = Promise.resolve();
  const enqueue = (job) => {
    queue = queue.then(job).catch(reportError);
    return queue;
  };

  window.__pierre = (message) => {
    if (message.reactVersion) reactVersion = message.reactVersion;
    if (message.type === 'mount') {
      enqueue(() => renderer.mount(message));
    } else if (message.type === 'props') {
      enqueue(async () => {
        renderer.updateProps(message);
        await renderer.render();
      });
    }
  };

  post({ type: 'init' });
`;

export const TEMPLATE: string = render(HTML, { runtime: RUNTIME });
