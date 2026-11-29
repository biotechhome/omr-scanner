/* Background worker: marker detection for the live preview and full sheet reading. */
importScripts('omr-engine.js', 'template.js');
const TPL = self.OMR_TEMPLATE;
let modelReady = fetch('digit_model.json').then(r => r.json()).then(j => { OMR.setDigitModel(j); }).catch(() => {});

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'detect') {
      const img = { width: m.width, height: m.height, data: new Uint8ClampedArray(m.buffer) };
      const pts = OMR.findMarkers(img);
      self.postMessage({ id: m.id, type: 'detect', pts });
    } else if (m.type === 'read') {
      await modelReady;
      const img = { width: m.width, height: m.height, data: new Uint8ClampedArray(m.buffer) };
      const r = OMR.read(img, TPL, m.corners ? { corners: m.corners } : {});
      const out = { id: m.id, type: 'read', result: r };
      if (r.ok) {
        // sheet image (4 px/mm) for the record, and the identity area (8 px/mm) for questions
        const sheet = OMR.crop(img, r.H, 0, 0, 230, 110, 4);
        const ident = OMR.crop(img, r.H, 12, 36, 84, 62, 8);
        out.sheet = { w: sheet.width, h: sheet.height, buf: sheet.data.buffer };
        out.ident = { w: ident.width, h: ident.height, buf: ident.data.buffer };
        delete r.H;
        self.postMessage(out, [sheet.data.buffer, ident.data.buffer]);
        return;
      }
      self.postMessage(out);
    }
  } catch (err) {
    self.postMessage({ id: m.id, type: m.type, error: String(err && err.message || err) });
  }
};
