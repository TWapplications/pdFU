// Runs before pdFU in its own window. It stands in for the parts of the browser that Windows does better here: the
// Open and Save windows, files opened from Explorer, and the title bar. pdFU itself is the same page as on the web.
(() => {
  const host = window.chrome && window.chrome.webview;
  if (!host || window !== window.top || window.pdfuShell) return;
  const waiting = new Map(), hears = {}, early = {}, keys = new WeakMap();      // keys: which of Windows' files a handle is
  let next = 1;
  // ask Windows for something; files and folders travel beside the message, as handles
  const call = (what, args = {}, handles = []) => new Promise((ok, fail) => {
    const id = next++;
    waiting.set(id, { ok, fail });
    const m = { id, what, ...args, keys: handles.map((h) => keys.get(h) || '') };
    if (handles.length) host.postMessageWithAdditionalObjects(m, handles); else host.postMessage(m);
  });
  host.addEventListener('message', (e) => {
    const m = e.data || {}, handles = [...(e.additionalObjects || [])];
    handles.forEach((h, i) => { if (h && m.keys?.[i]) keys.set(h, m.keys[i]); });
    if (m.id) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (!w) return;
      if (m.error) w.fail(new DOMException(m.message || m.error, m.error)); else w.ok({ ...m, handles });
    } else if (hears[m.event]) hears[m.event].forEach((f) => f({ ...m, handles }));
    else if (m.event !== 'closing') (early[m.event] = early[m.event] || []).push({ ...m, handles });       // pdFU is still starting
  });
  window.pdfuShell = Object.freeze({ version: 7, call, on: (event, f) => { (hears[event] = hears[event] || []).push(f); (early[event] || []).splice(0).forEach(f); } });

  // Open, Save and folder windows: Windows' own, with no folder off limits and nothing to allow afterwards
  const kinds = (types) => (types || []).map((t) => ({ name: t.description || '', ext: Object.values(t.accept || {}).flat() }));
  const start = (o) => (o && o.startIn && typeof o.startIn === 'object' ? [o.startIn] : []);
  const define = (name, f) => Object.defineProperty(window, name, { value: f, configurable: true, writable: true });
  define('showOpenFilePicker', async (o = {}) => (await call('open', { multiple: !!o.multiple, types: kinds(o.types) }, start(o))).handles);
  define('showSaveFilePicker', async (o = {}) => (await call('save', { name: o.suggestedName || '', types: kinds(o.types) }, start(o))).handles[0]);
  define('showDirectoryPicker', async (o = {}) => (await call('folder', {}, start(o))).handles[0]);

  // A file remembered from an earlier day: you opened it with pdFU before, so it is not asked about again
  const proto = window.FileSystemHandle && window.FileSystemHandle.prototype;
  if (proto && proto.queryPermission) {
    const query = proto.queryPermission, request = proto.requestPermission;
    const sure = async function (o) {
      let r = await query.call(this, o);
      if (r !== 'granted') { try {
        // it can come from pdFU's own storage, where it lost its key: then Windows' side looks for it among the files opened before, by name
        const { handles } = await call('grant', { names: [this.name] }, [this]);
        if (!keys.has(this)) for (const h of handles) if (await this.isSameEntry(h)) { keys.set(this, keys.get(h)); break; }
        r = await query.call(this, o);
      } catch (e) { /* as before */ } }
      return r;
    };
    proto.queryPermission = sure;
    proto.requestPermission = async function (o) { const r = await sure.call(this, o); return r === 'granted' ? r : request.call(this, o); };
  }

  // Files opened from Windows
  const kept = [];
  let take = null;
  const give = (m) => { const p = { files: m.handles, targetURL: location.href }; if (take) take(p); else kept.push(p); };
  Object.defineProperty(window, 'launchQueue', { value: { setConsumer(f) { take = f; kept.splice(0).forEach(f); } }, configurable: true });
  window.pdfuShell.on('files', give);

  // The title bar is pdFU's own from the start
  Object.defineProperty(navigator, 'windowControlsOverlay', { configurable: true, value: {
    visible: true, addEventListener() {}, removeEventListener() {}, getTitlebarAreaRect: () => new DOMRect(0, 0, innerWidth - 138, 33) } });

  host.postMessage({ what: 'ready' });
})();
