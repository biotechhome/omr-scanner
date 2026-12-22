/* OMR Scanner app: exams, answer keys, live scanning, results and exports. */
const App = (() => {
  const $ = (s, r) => (r || document).querySelector(s);
  const view = () => $('#view');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (Math.round(n * 100) / 100).toString();
  const SETS = ['A', 'B', 'C', 'D'];
  const GROUPS = ['Science', 'Arts', 'Commerce'];
  const GROUP_BN = { Science: 'Science', Arts: 'Arts', Commerce: 'Commerce' };
  const CLASSES = ['XI', 'XII'];

  // ---------- settings ----------
  function settings() { try { return Object.assign({ institution: 'রংপুর সরকারি কলেজ, রংপুর' }, JSON.parse(localStorage.getItem('omr-settings') || '{}')); } catch (e) { return { institution: '' }; } }
  function saveSettings(s) { try { localStorage.setItem('omr-settings', JSON.stringify(s)); } catch (e) {} }

  // ---------- ui helpers ----------
  let toastT = null;
  function toast(t, ms) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, ms || 2600); }
  function openModal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; return $('#modalBody'); }
  function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && !$('#modal').dataset.lock) closeModal(); });
  function choose(title, sub, options) {
    return new Promise(res => {
      const b = openModal(`<h2>${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}
        ${options.map((o, i) => `<button class="menu-item" data-i="${i}">${esc(o.t)}</button>`).join('')}
        <button class="btn ghost" style="width:100%;margin-top:6px" data-x>বাতিল</button>`);
      b.querySelectorAll('[data-i]').forEach(x => x.onclick = () => { closeModal(); res(options[+x.dataset.i].v); });
      b.querySelector('[data-x]').onclick = () => { closeModal(); res(null); };
    });
  }
  function confirmBox(title, sub, yes, no) {
    return new Promise(res => {
      const b = openModal(`<h2>${esc(title)}</h2><p class="muted">${esc(sub || '')}</p>
        <div class="row" style="margin-top:12px"><button class="btn" data-n style="flex:1">${esc(no || 'না')}</button><button class="btn pri" data-y style="flex:1">${esc(yes || 'হ্যাঁ')}</button></div>`);
      b.querySelector('[data-y]').onclick = () => { closeModal(); res(true); };
      b.querySelector('[data-n]').onclick = () => { closeModal(); res(false); };
    });
  }
  function setHeader(title, back) { $('#title').textContent = title; $('#backBtn').hidden = !back; $('#backBtn').onclick = back || null; }
  function chips(name, list, sel, labels) {
    return `<div class="chips" data-chips="${name}">${list.map(v => `<button type="button" class="chip ${v === sel ? 'on' : ''}" data-v="${esc(v)}">${esc(labels ? labels[v] || v : v)}</button>`).join('')}</div>`;
  }
  function bindChips(root, onChange) {
    root.querySelectorAll('[data-chips]').forEach(g => g.querySelectorAll('.chip').forEach(c => c.onclick = () => {
      g.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); onChange && onChange(g.dataset.chips, c.dataset.v);
    }));
  }
  const chipVal = (root, name) => { const c = root.querySelector(`[data-chips="${name}"] .chip.on`); return c ? c.dataset.v : ''; };

  // ---------- scoring ----------
  function score(exam, r) {
    const set = exam.sets === 1 ? 'A' : r.set;
    const key = exam.keys[set];
    const o = { correct: 0, wrong: 0, multi: 0, blank: 0, marks: 0, full: 0, noKey: !key || !key.some(Boolean) };
    for (let q = 0; q < exam.qcount; q++) {
      const k = key ? key[q] : ''; if (!k) continue; o.full += exam.pm;
      const a = r.answers[q];
      if (a === k) o.correct++; else if (a === '') o.blank++; else if (a === '*') o.multi++; else o.wrong++;
    }
    o.marks = Math.round((o.correct * exam.pm - (o.wrong + o.multi) * exam.neg) * 100) / 100;
    return o;
  }
  const rollSort = (a, b) => (a.cls || '').localeCompare(b.cls || '') || (a.group || '').localeCompare(b.group || '') || (parseInt(a.roll, 10) || 0) - (parseInt(b.roll, 10) || 0);
  function rowsFor(exam, results) {
    return results.slice().sort(rollSort).map((r, i) => {
      const s = score(exam, r);
      return Object.assign({ seq: i + 1, roll: r.roll, cls: r.cls, group: r.group, set: exam.sets === 1 ? (r.set && r.set !== '*' ? r.set : '-') : r.set, subject: r.subject, answers: r.answers, note: (r.notes || []).join('; '), rec: r }, s);
    });
  }

  // ---------- views ----------
  async function home() {
    setHeader('OMR স্ক্যানার', null);
    const exams = await DB.exams(), all = await DB.allResults();
    const count = {}; all.forEach(r => count[r.examId] = (count[r.examId] || 0) + 1);
    view().innerHTML = (exams.length ? exams.map(e => {
      const hasKey = e.setNames.some(s => (e.keys[s] || []).some(Boolean));
      return `<div class="card exam-item" data-id="${e.id}">
        <div class="ico">${esc((e.name || '?').trim().charAt(0))}</div>
        <div style="flex:1;min-width:0"><h3>${esc(e.name)}</h3>
          <div class="muted">${esc(e.date || '')}${e.subject ? ' • বিষয় কোড ' + esc(e.subject) : ''} • ${e.qcount} প্রশ্ন${e.sets > 1 ? ' • ' + e.sets + ' সেট' : ''}</div>
          <div style="margin-top:6px"><span class="badge">স্ক্যান: ${count[e.id] || 0}</span> ${hasKey ? '' : '<span class="badge warn">উত্তরমালা দেওয়া হয়নি</span>'}</div></div>
        <div style="font-size:22px;color:#94a3b8">›</div></div>`;
    }).join('') : `<div class="empty"><div style="font-size:54px">📝</div><h3>এখনো কোনো পরীক্ষা নেই</h3><p>নিচের "নতুন পরীক্ষা" চাপুন, উত্তরমালা দিন, তারপর ক্যামেরা ধরলেই খাতা দেখা হয়ে যাবে।</p></div>`)
      + `<button class="btn pri fab" id="newExam">＋ নতুন পরীক্ষা</button>`;
    view().querySelectorAll('[data-id]').forEach(c => c.onclick = () => go('#/exam/' + c.dataset.id));
    $('#newExam').onclick = () => go('#/new');
    $('#menuBtn').onclick = homeMenu;
  }

  async function homeMenu() {
    const v = await choose('মেনু', '', [
      { v: 'inst', t: '🏫 প্রতিষ্ঠানের নাম (PDF-এ ছাপা হবে)' },
      { v: 'sheet', t: '🖨️ খালি উত্তরপত্র (প্রেসের PDF)' },
      { v: 'backup', t: '💾 সব তথ্যের ব্যাকআপ নিন' },
      { v: 'restore', t: '♻️ ব্যাকআপ থেকে ফিরিয়ে আনুন' },
      { v: 'about', t: 'ℹ️ অ্যাপ সম্পর্কে' }]);
    if (v === 'inst') {
      const b = openModal(`<h2>প্রতিষ্ঠানের নাম</h2><input class="in" id="inst" value="${esc(settings().institution)}"><div class="row" style="margin-top:12px"><button class="btn pri" id="ok" style="flex:1">সংরক্ষণ</button></div>`);
      b.querySelector('#ok').onclick = () => { const s = settings(); s.institution = b.querySelector('#inst').value.trim(); saveSettings(s); closeModal(); toast('সংরক্ষণ হয়েছে'); };
    } else if (v === 'sheet') {
      const a = document.createElement('a'); a.href = 'OMR_BH-OMR30-V1_23x11cm.pdf'; a.download = 'OMR_BH-OMR30-V1_23x11cm.pdf'; a.click();
    } else if (v === 'backup') {
      Export.backup({ app: 'omr-scanner', v: 1, exams: await DB.exams(), results: await DB.allResults(), settings: settings() });
    } else if (v === 'restore') {
      const f = await pickFiles('application/json,.json', false); if (!f.length) return;
      try {
        const d = JSON.parse(await f[0].text()); if (d.app !== 'omr-scanner') throw 0;
        for (const e of d.exams) await DB.putExam(e);
        for (const r of d.results) await DB.putResult(r);
        if (d.settings) saveSettings(d.settings);
        toast(`ফিরিয়ে আনা হয়েছে: ${d.exams.length}টি পরীক্ষা, ${d.results.length}টি ফলাফল`); route();
      } catch (e) { toast('এটি সঠিক ব্যাকআপ ফাইল নয়'); }
    } else if (v === 'about') {
      openModal(`<h2>OMR স্ক্যানার</h2><p>উত্তরপত্র: BH-OMR30-V1 (২৩ × ১১ সেমি, ৩০ প্রশ্ন)</p><p class="muted">সব তথ্য এই ডিভাইসেই থাকে, ইন্টারনেট লাগে না। অন্য ডিভাইসে নিতে ব্যাকআপ ফাইল ব্যবহার করুন।</p><button class="btn pri" style="width:100%" onclick="App.closeModal()">ঠিক আছে</button>`);
    }
  }

  function pickFiles(accept, multiple) {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple;
      i.onchange = () => res(Array.from(i.files || [])); i.click();
    });
  }

  async function examForm(id) {
    const e = id ? await DB.exam(id) : null;
    setHeader(e ? 'পরীক্ষা সম্পাদনা' : 'নতুন পরীক্ষা', () => history.back());
    $('#menuBtn').onclick = null;
    const today = new Date().toISOString().slice(0, 10);
    view().innerHTML = `<div class="card">
      <label class="f">পরীক্ষার নাম *</label><input class="in" id="name" placeholder="যেমন: প্রাণিবিজ্ঞান ১ম পত্র — অর্ধবার্ষিক" value="${esc(e ? e.name : '')}">
      <label class="f">তারিখ</label><input class="in" type="date" id="date" value="${esc(e ? e.date : today)}">
      <label class="f">বিষয় কোড (ঐচ্ছিক)</label><input class="in" id="subject" inputmode="numeric" maxlength="3" placeholder="যেমন: 178" value="${esc(e ? e.subject : '')}">
      <label class="f">কয়টি সেট?</label>${chips('sets', ['1', '2', '3', '4'], String(e ? e.sets : 1))}
      <div class="muted" style="margin-top:4px">একটি সেট হলে উত্তরপত্রের সেটের ঘর দেখা হবে না।</div>
      <label class="f">প্রশ্নের সংখ্যা</label><input class="in" type="number" id="qcount" min="1" max="30" value="${e ? e.qcount : 30}">
      <div class="row"><div style="flex:1"><label class="f">প্রতি সঠিক উত্তরে নম্বর</label><input class="in" type="number" step="0.25" id="pm" value="${e ? e.pm : 1}"></div>
      <div style="flex:1"><label class="f">প্রতি ভুলে কাটা (না থাকলে ০)</label><input class="in" type="number" step="0.25" id="neg" value="${e ? e.neg : 0}"></div></div>
      </div><button class="btn pri big" id="save">${e ? 'সংরক্ষণ করুন' : 'পরের ধাপ: উত্তরমালা ›'}</button>`;
    bindChips(view());
    $('#save').onclick = async () => {
      const name = $('#name').value.trim(); if (!name) { toast('পরীক্ষার নাম লিখুন'); return; }
      const sets = +chipVal(view(), 'sets') || 1, qcount = Math.max(1, Math.min(30, parseInt($('#qcount').value, 10) || 30));
      const ex = e || { id: DB.uid(), created: Date.now(), keys: {} };
      Object.assign(ex, { name, date: $('#date').value, subject: $('#subject').value.trim(), sets, setNames: SETS.slice(0, sets), qcount,
        pm: parseFloat($('#pm').value) || 1, neg: Math.abs(parseFloat($('#neg').value) || 0) });
      ex.setNames.forEach(s => { if (!ex.keys[s]) ex.keys[s] = new Array(30).fill(''); });
      await DB.putExam(ex);
      if (e) { toast('সংরক্ষণ হয়েছে'); history.back(); } else location.replace('#/exam/' + ex.id + '/key');
    };
  }

  async function keyEditor(id, setTab) {
    const e = await DB.exam(id); if (!e) return go('#/');
    let cur = setTab && e.setNames.includes(setTab) ? setTab : e.setNames[0];
    const keys = JSON.parse(JSON.stringify(e.keys));
    setHeader('উত্তরমালা', () => go('#/exam/' + id));
    $('#menuBtn').onclick = null;
    function render() {
      const k = keys[cur];
      const filled = k.slice(0, e.qcount).filter(Boolean).length;
      view().innerHTML = `${e.sets > 1 ? `<div class="tabs">${e.setNames.map(s => `<button class="tab ${s === cur ? 'on' : ''}" data-s="${s}">সেট ${s}</button>`).join('')}</div>` : ''}
        <button class="btn big" id="scanKey" style="margin-bottom:10px">📷 সঠিক উত্তর ভরাট করা উত্তরপত্র স্ক্যান করে বসান</button>
        <div class="card" style="padding:8px"><div class="row" style="padding:4px 8px 8px"><b>${e.sets > 1 ? 'সেট ' + cur : 'উত্তর'}</b><span class="spacer"></span><span class="badge">${filled}/${e.qcount}</span></div>
        <div class="keygrid">${Array.from({ length: e.qcount }, (_, q) => `<div class="krow"><span class="qn">${q + 1}</span>${'ABCD'.split('').map(L => `<button class="kb ${k[q] === L ? 'on' : ''}" data-q="${q}" data-l="${L}">${L}</button>`).join('')}</div>`).join('')}</div></div>
        <button class="btn pri big" id="saveKey">সংরক্ষণ করুন</button>`;
      view().querySelectorAll('.tab').forEach(t => t.onclick = () => { cur = t.dataset.s; render(); });
      view().querySelectorAll('.kb').forEach(b => b.onclick = () => {
        const q = +b.dataset.q; keys[cur][q] = keys[cur][q] === b.dataset.l ? '' : b.dataset.l;
        b.parentNode.querySelectorAll('.kb').forEach(x => x.classList.toggle('on', x.dataset.l === keys[cur][q]));
        const n = keys[cur].slice(0, e.qcount).filter(Boolean).length; view().querySelector('.badge').textContent = n + '/' + e.qcount;
      });
      $('#saveKey').onclick = async () => { e.keys = keys; await DB.putExam(e); toast('উত্তরমালা সংরক্ষণ হয়েছে'); go('#/exam/' + id); };
      $('#scanKey').onclick = () => {
        Scanner.start({
          title: 'উত্তরমালা স্ক্যান', countText: () => (e.sets > 1 ? 'সেট ঘরে ভরাট না থাকলে "সেট ' + cur + '" ধরা হবে' : ''),
          onRead: async (res) => {
            const r = res.result; const s = (e.sets > 1 && e.setNames.includes(r.set)) ? r.set : cur;
            keys[s] = r.answers.map(a => (a === '*' ? '' : a)); cur = s;
            return { close: true };
          },
          onClose: () => {}
        }).then(() => {});
        const iv = setInterval(() => { if ($('#scanner').hidden) { clearInterval(iv); render(); const n = keys[cur].slice(0, e.qcount).filter(Boolean).length; if (n) toast(`সেট ${cur}: ${n}টি উত্তর বসানো হয়েছে — দেখে নিয়ে সংরক্ষণ করুন`, 4000); } }, 300);
      };
    }
    render();
  }

  let cache = { examId: null, results: [] };
  async function examPage(id) {
    const e = await DB.exam(id); if (!e) return go('#/');
    const results = await DB.results(id); cache = { examId: id, results };
    setHeader(e.name, () => go('#/'));
    $('#menuBtn').onclick = async () => {
      const v = await choose(e.name, '', [{ v: 'key', t: '🔑 উত্তরমালা' }, { v: 'edit', t: '✏️ পরীক্ষার তথ্য সম্পাদনা' }, { v: 'del', t: '🗑️ পরীক্ষা মুছে ফেলুন' }]);
      if (v === 'key') go('#/exam/' + id + '/key');
      if (v === 'edit') go('#/exam/' + id + '/edit');
      if (v === 'del' && await confirmBox('পরীক্ষাটি মুছবেন?', `"${e.name}" ও এর ${results.length}টি ফলাফল স্থায়ীভাবে মুছে যাবে।`, 'মুছুন', 'বাতিল')) { await DB.delExam(id); toast('মুছে ফেলা হয়েছে'); go('#/'); }
    };
    const rows = rowsFor(e, results);
    const hasKey = e.setNames.some(s => (e.keys[s] || []).some(Boolean));
    const avg = rows.length ? fmt(rows.reduce((s, r) => s + r.marks, 0) / rows.length) : '–';
    const top = rows.length ? fmt(Math.max(...rows.map(r => r.marks))) : '–';
    view().innerHTML = `${hasKey ? '' : `<div class="card" style="border-left:5px solid var(--warn)"><b>উত্তরমালা দেওয়া হয়নি</b><div class="muted">স্ক্যান করা যাবে, উত্তরমালা দিলে নম্বর নিজে থেকেই হিসাব হবে।</div><button class="btn" style="margin-top:8px" onclick="location.hash='#/exam/${id}/key'">🔑 উত্তরমালা দিন</button></div>`}
      <div class="stats"><div class="stat"><b>${rows.length}</b><span>স্ক্যান হয়েছে</span></div><div class="stat"><b>${avg}</b><span>গড় নম্বর</span></div><div class="stat"><b>${top}</b><span>সর্বোচ্চ</span></div></div>
      <button class="btn pri big" id="scan">📷 ক্যামেরা দিয়ে খাতা দেখুন</button>
      <div class="row" style="margin:10px 0 14px"><button class="btn" id="fromImg" style="flex:1">🖼️ ছবি থেকে</button></div>
      ${rows.length ? `<div class="row" style="margin-bottom:8px"><b>ফলাফল</b><span class="spacer"></span>
        <button class="btn" id="xPdf">PDF</button><button class="btn" id="xXlsx">Excel</button><button class="btn" id="xCsv">CSV</button></div>
      <div class="tbox"><table class="t"><thead><tr><th>ক্রম</th><th>রোল</th><th>শ্রেণি</th><th>গ্রুপ</th>${e.sets > 1 ? '<th>সেট</th>' : ''}<th>সঠিক</th><th>ভুল</th><th>ফাঁকা</th><th>নম্বর</th></tr></thead>
      <tbody>${rows.map(r => `<tr data-id="${r.rec.id}"><td>${r.seq}</td><td><b>${esc(r.roll)}</b></td><td>${esc(r.cls)}</td><td>${esc(GROUP_BN[r.group] || r.group)}</td>${e.sets > 1 ? `<td>${esc(r.set)}</td>` : ''}<td class="ok">${r.correct}</td><td class="bad">${r.wrong + r.multi}</td><td>${r.blank}</td><td><b>${r.noKey ? '–' : fmt(r.marks)}</b></td></tr>`).join('')}</tbody></table></div>
      <div class="muted" style="margin-top:6px">কোনো সারিতে চাপ দিলে খাতার ছবি ও প্রতিটি উত্তর দেখা যাবে।</div>`
      : `<div class="empty"><div style="font-size:46px">📷</div>উপরের বোতাম চেপে উত্তরপত্রের উপর ক্যামেরা ধরুন — নিজে থেকেই পড়ে নেবে।</div>`}`;
    $('#scan').onclick = () => startScan(e);
    $('#fromImg').onclick = () => fromImages(e);
    if (rows.length) {
      $('#xPdf').onclick = () => Export.pdf(e, rows).catch(err => toast('PDF তৈরি করা যায়নি'));
      $('#xXlsx').onclick = () => Export.xlsx(e, rows).catch(err => toast('Excel তৈরি করা যায়নি'));
      $('#xCsv').onclick = () => Export.csv(e, rows);
      view().querySelectorAll('tbody tr').forEach(tr => tr.onclick = () => detail(e, results.find(r => r.id === tr.dataset.id)));
    }
  }

  // ---------- result detail ----------
  function detail(e, r) {
    const s = score(e, r), set = e.sets === 1 ? 'A' : r.set, key = e.keys[set] || [];
    const b = openModal(`<h2>রোল ${esc(r.roll)} <span class="muted">${esc(r.cls)} • ${esc(GROUP_BN[r.group] || r.group)}${e.sets > 1 ? ' • সেট ' + esc(r.set) : ''}</span></h2>
      <div class="row" style="margin-bottom:8px"><span class="badge">নম্বর: ${s.noKey ? '–' : fmt(s.marks) + ' / ' + fmt(s.full)}</span><span class="badge">সঠিক ${s.correct}</span><span class="badge warn">ভুল ${s.wrong}${s.multi ? ' (একাধিক ' + s.multi + ')' : ''}</span><span class="badge">ফাঁকা ${s.blank}</span></div>
      ${r.img ? `<img class="thumb" src="${r.img}" alt="উত্তরপত্র">` : ''}
      ${(r.notes || []).length ? `<p class="muted">ℹ️ ${esc(r.notes.join('; '))}</p>` : ''}
      <div class="ansgrid" style="margin:10px 0">${Array.from({ length: e.qcount }, (_, q) => {
        const a = r.answers[q], k = key[q]; const c = !k ? 'b' : a === k ? 'c' : a === '' ? 'b' : a === '*' ? 'm' : 'w';
        return `<div class="ans ${c}">${q + 1}<b>${a === '*' ? 'একাধিক' : (a || '–')}</b>${k && a !== k ? '<span>সঠিক: ' + k + '</span>' : ''}</div>`;
      }).join('')}</div>
      <details><summary class="muted" style="cursor:pointer;padding:6px 0">✏️ রোল / শ্রেণি / গ্রুপ ঠিক করুন</summary>
        <label class="f">রোল</label><input class="in" id="dRoll" inputmode="numeric" value="${esc(r.roll)}">
        <label class="f">শ্রেণি</label>${chips('cls', CLASSES, r.cls)}
        <label class="f">গ্রুপ</label>${chips('group', GROUPS, r.group, GROUP_BN)}
        ${e.sets > 1 ? `<label class="f">সেট</label>${chips('set', e.setNames, r.set)}` : ''}
        <button class="btn pri" id="dSave" style="width:100%;margin-top:10px">পরিবর্তন সংরক্ষণ</button></details>
      <div class="row" style="margin-top:12px"><button class="btn danger" id="dDel">🗑️ মুছুন</button><span class="spacer"></span><button class="btn pri" id="dClose">বন্ধ</button></div>`);
    bindChips(b);
    b.querySelector('#dClose').onclick = closeModal;
    b.querySelector('#dDel').onclick = async () => { if (await confirmBox('এই ফলাফল মুছবেন?', 'রোল ' + r.roll, 'মুছুন', 'বাতিল')) { await DB.delResult(r.id); toast('মুছে ফেলা হয়েছে'); route(); } };
    b.querySelector('#dSave').onclick = async () => {
      r.roll = b.querySelector('#dRoll').value.trim(); r.cls = chipVal(b, 'cls'); r.group = chipVal(b, 'group'); if (e.sets > 1) r.set = chipVal(b, 'set');
      await DB.putResult(r); closeModal(); toast('সংরক্ষণ হয়েছে'); route();
    };
  }

  // ---------- reading pipeline (camera and images share this) ----------
  function sheetJpeg(o) { return imageDataToCanvas(o).toDataURL('image/jpeg', 0.72); }
  let lastSig = '', lastAt = 0, lastUndo = null;
  // undo the last camera save (button on the result card)
  async function undoLast() {
    const u = lastUndo; lastUndo = null; if (!u) return;
    const results = cache.examId === u.e.id ? cache.results : [];
    const i = results.findIndex(x => x.id === u.rec.id); if (i >= 0) results.splice(i, 1);
    if (u.old) { await DB.putResult(u.old); results.push(u.old); } else await DB.delResult(u.rec.id);
    lastSig = ''; Scanner.rearm(); Scanner.showCard('<div>বাতিল হয়েছে ↩</div><div class="muted">খাতাটি আবার ঠিকমতো ক্যামেরায় ধরুন</div>', 'warn', 2200);
    const c = document.getElementById('scanCount'); if (c) c.textContent = 'স্ক্যান হয়েছে: ' + results.length;
  }
  document.addEventListener('click', ev => { if (ev.target.closest && ev.target.closest('[data-undo]')) undoLast(); });

  async function askMissing(e, rec, need, res) {
    const ident = res.ident ? imageDataToCanvas(res.ident).toDataURL('image/jpeg', 0.85) : '';
    $('#modal').dataset.lock = '1';
    return new Promise(done => {
      const b = openModal(`<h2>কিছু তথ্য বোঝা যায়নি</h2><p class="muted">খাতার ছবি দেখে ঠিক করে দিন।</p>
        ${ident ? `<img class="thumb" src="${ident}" style="margin-bottom:6px">` : ''}
        ${need.roll ? `<label class="f">রোল নম্বর</label><input class="in" id="mRoll" inputmode="numeric" maxlength="4" value="${esc(rec.roll.replace(/\?/g, ''))}" placeholder="${esc(rec.roll)}">` : ''}
        ${need.cls ? `<label class="f">শ্রেণি</label>${chips('cls', CLASSES, '')}` : ''}
        ${need.group ? `<label class="f">গ্রুপ</label>${chips('group', GROUPS, '', GROUP_BN)}` : ''}
        ${need.set ? `<label class="f">সেট</label>${chips('set', e.setNames, '')}` : ''}
        <div class="row" style="margin-top:14px"><button class="btn" id="mSkip" style="flex:1">বাদ দিন</button><button class="btn pri" id="mOk" style="flex:2">সংরক্ষণ</button></div>`);
      bindChips(b);
      const f = b.querySelector('#mRoll'); if (f) setTimeout(() => f.focus(), 200);
      b.querySelector('#mSkip').onclick = () => { delete $('#modal').dataset.lock; closeModal(); done(false); };
      b.querySelector('#mOk').onclick = () => {
        if (need.roll) { const v = f.value.trim(); if (!/^\d{1,4}$/.test(v)) { toast('সঠিক রোল লিখুন'); return; } rec.roll = v; rec.notes.push('রোল হাতে বসানো'); }
        if (need.cls) { const v = chipVal(b, 'cls'); if (!v) { toast('শ্রেণি বেছে নিন'); return; } rec.cls = v; }
        if (need.group) { const v = chipVal(b, 'group'); if (!v) { toast('গ্রুপ বেছে নিন'); return; } rec.group = v; }
        if (need.set) { const v = chipVal(b, 'set'); if (!v) { toast('সেট বেছে নিন'); return; } rec.set = v; }
        delete $('#modal').dataset.lock; closeModal(); done(true);
      };
    });
  }

  function askDuplicate(e, old, rec) {
    const so = score(e, old), sn = score(e, rec);
    $('#modal').dataset.lock = '1';
    return new Promise(done => {
      const b = openModal(`<h2>⚠️ এই রোল আগেই স্ক্যান হয়েছে</h2>
        <p>রোল <b>${esc(rec.roll)}</b> • ${esc(rec.cls)} • ${esc(GROUP_BN[rec.group] || rec.group)}</p>
        <div class="row"><span class="badge">আগের নম্বর: ${so.noKey ? '–' : fmt(so.marks)}</span><span class="badge">এখনকার নম্বর: ${sn.noKey ? '–' : fmt(sn.marks)}</span></div>
        ${(() => { const d = []; for (let q = 0; q < e.qcount; q++) if ((old.answers[q] || '') !== (rec.answers[q] || '')) d.push(`প্রশ্ন ${q + 1}: ${old.answers[q] === '*' ? 'একাধিক' : old.answers[q] || 'ফাঁকা'} → ${rec.answers[q] === '*' ? 'একাধিক' : rec.answers[q] || 'ফাঁকা'}`);
           if (old.set !== rec.set && e.sets > 1) d.push(`সেট: ${old.set || '–'} → ${rec.set || '–'}`);
           return d.length ? `<p class="muted" style="margin:10px 0 0">যেখানে আলাদা:<br>${d.slice(0, 8).map(esc).join('<br>')}${d.length > 8 ? '<br>…আরও ' + (d.length - 8) + 'টি' : ''}</p>` : ''; })()}
        <div class="row" style="margin-top:14px"><button class="btn" id="dKeep" style="flex:1">বাদ দিন (আগেরটা থাকবে)</button><button class="btn pri" id="dRep" style="flex:1">নতুনটা রাখুন</button></div>`);
      b.querySelector('#dKeep').onclick = () => { delete $('#modal').dataset.lock; closeModal(); done(false); };
      b.querySelector('#dRep').onclick = () => { delete $('#modal').dataset.lock; closeModal(); done(true); };
    });
  }

  // returns {card, cls, ignored}
  async function handleRead(e, res, fromCamera) {
    const r = res.result;
    const sig = [r.roll.value, r.cls, r.group, r.answers.join('')].join('|');
    if (fromCamera && sig === lastSig && Date.now() - lastAt < 8000) { lastAt = Date.now(); return { ignored: true }; }
    lastSig = sig; lastAt = Date.now();
    const rec = { id: DB.uid(), examId: e.id, roll: r.roll.value.replace(/^0+(?=\d)/, ''), cls: r.cls, group: r.group, set: r.set, subject: r.subject.value,
      answers: r.answers, notes: [], created: Date.now() };
    if (r.roll.fromHandwriting.length) rec.notes.push('রোল হাতের লেখা থেকে সংশোধিত');
    const need = { roll: r.roll.value.includes('?'), cls: !CLASSES.includes(r.cls), group: !GROUPS.includes(r.group), set: e.sets > 1 && !e.setNames.includes(r.set) };
    if (need.roll) rec.roll = r.roll.value;
    if (need.roll || need.cls || need.group || need.set) {
      const ok = await askMissing(e, rec, need, res);
      if (!ok) return { card: 'বাদ দেওয়া হয়েছে', cls: 'warn' };
    }
    const results = cache.examId === e.id ? cache.results : (cache = { examId: e.id, results: await DB.results(e.id) }).results;
    const old = results.find(x => x.roll === rec.roll && x.cls === rec.cls && x.group === rec.group);
    if (old && old.answers.join(',') === rec.answers.join(',') && (e.sets === 1 || old.set === rec.set)) {
      // the same sheet shown again: nothing changed, no question needed
      return { ignored: true, card: `<div>রোল <b>${esc(rec.roll)}</b> আগেই নেওয়া হয়েছে</div><div class="muted">আবার পড়ে একই ফল পাওয়া গেছে ✓</div>`, cls: 'good', ms: 2200 };
    }
    if (old) {
      const rep = await askDuplicate(e, old, rec);
      if (!rep) return { card: `রোল ${esc(rec.roll)} — আগেরটাই রাখা হয়েছে`, cls: 'warn' };
      rec.id = old.id; results.splice(results.indexOf(old), 1);
    }
    rec.img = res.sheet ? sheetJpeg(res.sheet) : '';
    await DB.putResult(rec); results.push(rec);
    lastUndo = { e, rec, old: old || null, at: Date.now() };
    const s = score(e, rec);
    return {
      card: `<div>রোল <b>${esc(rec.roll)}</b> • ${esc(rec.cls)} • ${esc(GROUP_BN[rec.group] || rec.group)}${e.sets > 1 ? ' • সেট ' + esc(rec.set) : ''}</div>
        <div class="big">${s.noKey ? '✓ সংরক্ষিত' : fmt(s.marks) + ' / ' + fmt(s.full)}</div>
        <div class="muted">সঠিক ${s.correct} • ভুল ${s.wrong + s.multi} • ফাঁকা ${s.blank}</div>${rec.notes.length ? `<div class="muted">${esc(rec.notes.join('; '))}</div>` : ''}
        ${fromCamera ? '<button class="btn undo-btn" data-undo="1">↩ ভুল হলে বাতিল করুন</button>' : ''}`,
      cls: 'good', ms: 4500
    };
  }

  async function startScan(e) {
    cache = { examId: e.id, results: await DB.results(e.id) };
    lastSig = ''; lastAt = 0;
    Scanner.start({
      title: e.name, countText: () => 'স্ক্যান হয়েছে: ' + cache.results.length,
      onRead: (res) => handleRead(e, res, true),
      onClose: () => route()
    });
  }

  async function loadImage(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    const s = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return ctx.getImageData(0, 0, c.width, c.height);
  }

  async function fromImages(e) {
    const files = await pickFiles('image/*', true); if (!files.length) return;
    cache = { examId: e.id, results: await DB.results(e.id) };
    let ok = 0, fail = [], skipped = 0;
    for (let i = 0; i < files.length; i++) {
      toast(`পড়া হচ্ছে ${i + 1} / ${files.length} …`, 60000);
      try {
        const res = await Engine.read(await loadImage(files[i]));
        if (!res.result || !res.result.ok) { fail.push(files[i].name); continue; }
        const out = await handleRead(e, res, false);
        if (out.cls === 'warn') skipped++; else ok++;
      } catch (err) { fail.push(files[i].name); }
    }
    toast(`${ok}টি সংরক্ষিত${skipped ? `, ${skipped}টি বাদ` : ''}${fail.length ? `, ${fail.length}টি পড়া যায়নি` : ''}`, 5000);
    if (fail.length) openModal(`<h2>যে ছবিগুলো পড়া যায়নি</h2><p class="muted">চার কোণার কালো চিহ্ন পুরোটা দেখা যায় এমনভাবে আবার ছবি তুলুন।</p><ul>${fail.map(f => `<li>${esc(f)}</li>`).join('')}</ul><button class="btn pri" style="width:100%" onclick="App.closeModal()">ঠিক আছে</button>`);
    route();
  }

  // ---------- router ----------
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  function route() {
    const h = location.hash || '#/';
    let m;
    if ((m = h.match(/^#\/exam\/([^/]+)\/key$/))) return keyEditor(m[1]);
    if ((m = h.match(/^#\/exam\/([^/]+)\/edit$/))) return examForm(m[1]);
    if ((m = h.match(/^#\/exam\/([^/]+)$/))) return examPage(m[1]);
    if (h === '#/new') return examForm(null);
    return home();
  }
  window.addEventListener('hashchange', () => { if (!$('#scanner').hidden) Scanner.stop(); closeModal(); route(); });
  document.addEventListener('DOMContentLoaded', () => {
    route();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  });

  return { esc, fmt, toast, choose, closeModal, settings, score, _handleRead: handleRead, _rowsFor: rowsFor };
})();
