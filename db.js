/* Tiny IndexedDB wrapper: stores "exams" and "results" (results indexed by examId). */
const DB = (() => {
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('omr-scanner', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('exams', { keyPath: 'id' });
        const s = d.createObjectStore('results', { keyPath: 'id' });
        s.createIndex('examId', 'examId');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return dbp;
  }
  function tx(store, mode, fn) {
    return open().then(d => new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      let out; const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    }));
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return {
    uid,
    exams: () => tx('exams', 'readonly', s => s.getAll()).then(a => a.sort((x, y) => y.created - x.created)),
    exam: (id) => tx('exams', 'readonly', s => s.get(id)),
    putExam: (e) => tx('exams', 'readwrite', s => s.put(e)),
    delExam: async (id) => {
      const rs = await DB.results(id);
      await tx('results', 'readwrite', s => { rs.forEach(r => s.delete(r.id)); });
      return tx('exams', 'readwrite', s => s.delete(id));
    },
    results: (examId) => tx('results', 'readonly', s => s.index('examId').getAll(examId)),
    putResult: (r) => tx('results', 'readwrite', s => s.put(r)),
    delResult: (id) => tx('results', 'readwrite', s => s.delete(id)),
    allResults: () => tx('results', 'readonly', s => s.getAll()),
  };
})();
