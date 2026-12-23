// pdFU shows its own message cards (#dlg-msg) instead of the browser's alert / confirm / prompt.
// This makes each card reach a test the same way a browser box does: as a 'dialog' event on the page with
// message(), type(), accept([text]) and dismiss(), so a test's existing dialog handler answers it.
// A page with no dialog handler gets the card accepted. Call it before the page's first goto.
module.exports = async function qpmsg(page) {
  if (page.__qpmsg) return; page.__qpmsg = true;
  await page.exposeBinding('__qpMsg', (src, text, type) => new Promise((done) => {
    if (!page.listenerCount('dialog')) { done({ ok: true }); return; }
    page.emit('dialog', { message: () => text, type: () => type, defaultValue: () => '',
      accept: async (v) => done({ ok: true, v }), dismiss: async () => done({ ok: false }) });
  }));
  await page.addInitScript(() => {
    new MutationObserver(async () => {
      const d = document.getElementById('dlg-msg');
      if (!d || !d.open || d.__asked) return;
      d.__asked = true;
      const text = [d.querySelector('h2').textContent, d.querySelector('.m-text').innerText].filter(Boolean).join('\n\n');
      const type = d.classList.contains('has-input') ? 'prompt' : d.classList.contains('has-cancel') ? 'confirm' : 'alert';
      const r = await window.__qpMsg(text, type);
      if (r.ok && typeof r.v === 'string') document.getElementById('msg-input').value = r.v;
      d.__asked = false;
      document.getElementById(!r.ok ? 'msg-cancel' : d.classList.contains('has-other') ? 'msg-other' : 'msg-ok').click();      // (yes to "Unsaved changes" = go on without saving)
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['open'] });
  });
};
