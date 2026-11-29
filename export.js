/* Exports: CSV, XLSX and PDF. Libraries are loaded only when first needed. */
const Export = (() => {
  const loaded = {};
  function load(src) {
    if (!loaded[src]) loaded[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    return loaded[src];
  }
  function safeName(s) { return (s || 'exam').replace(/[\\/:*?"<>|]+/g, '_').trim(); }

  async function deliver(blob, filename) {
    const file = new File([blob], filename, { type: blob.type });
    const canShare = navigator.canShare && navigator.canShare({ files: [file] });
    const choice = await App.choose('ফাইল তৈরি হয়েছে', filename, [
      { v: 'dl', t: '⬇️ ডাউনলোড করুন' }].concat(canShare ? [{ v: 'share', t: '📤 শেয়ার করুন (WhatsApp ইত্যাদি)' }] : []));
    if (choice === 'share') { try { await navigator.share({ files: [file], title: filename }); } catch (e) {} return; }
    if (choice === 'dl') {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      App.toast('ডাউনলোড হয়েছে: ' + filename);
    }
  }

  // rows: [{seq, roll, cls, group, set, subject, correct, wrong, multi, blank, marks, answers[], note}]
  function table(exam, rows) {
    const qn = exam.qcount;
    const head = ['ক্রম', 'রোল', 'শ্রেণি', 'গ্রুপ', 'সেট', 'বিষয় কোড', 'সঠিক', 'ভুল', 'একাধিক', 'ফাঁকা', 'প্রাপ্ত নম্বর', 'মোট নম্বর'];
    for (let i = 1; i <= qn; i++) head.push('Q' + i);
    head.push('মন্তব্য');
    const body = rows.map(r => [r.seq, r.roll, r.cls, r.group, r.set, r.subject, r.correct, r.wrong, r.multi, r.blank, r.marks, r.full]
      .concat(r.answers.slice(0, qn).map(a => a === '*' ? 'MULTI' : a)).concat([r.note || '']));
    return { head, body };
  }

  async function csv(exam, rows) {
    const { head, body } = table(exam, rows);
    const esc = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const text = '﻿' + [head].concat(body).map(r => r.map(esc).join(',')).join('\r\n');
    await deliver(new Blob([text], { type: 'text/csv;charset=utf-8' }), safeName(exam.name) + '.csv');
  }

  async function xlsx(exam, rows) {
    await load('xlsx.full.min.js');
    const { head, body } = table(exam, rows);
    const info = [['পরীক্ষা', exam.name], ['তারিখ', exam.date || ''], ['বিষয় কোড', exam.subject || ''], ['প্রশ্ন সংখ্যা', exam.qcount],
      ['প্রতি সঠিকে নম্বর', exam.pm], ['প্রতি ভুলে কাটা', exam.neg], ['মোট পরীক্ষার্থী', rows.length], []];
    const ws = XLSX.utils.aoa_to_sheet(info.concat([head]).concat(body));
    ws['!cols'] = head.map((h, i) => ({ wch: i < 12 ? Math.max(8, String(h).length + 4) : 5 }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Result');
    const keyRows = [['প্রশ্ন'].concat(exam.setNames)];
    for (let q = 0; q < exam.qcount; q++) keyRows.push([q + 1].concat(exam.setNames.map(s => (exam.keys[s] || [])[q] || '')));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(keyRows), 'Answer key');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    await deliver(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), safeName(exam.name) + '.xlsx');
  }

  // PDF: render real HTML (so Bengali text shapes correctly) page by page, then put the images into an A4 PDF
  async function pdf(exam, rows) {
    App.toast('PDF তৈরি হচ্ছে…');
    await Promise.all([load('jspdf.umd.min.js'), load('html2canvas.min.js')]);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const per = 30, pages = Math.max(1, Math.ceil(rows.length / per));
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff;font-family:NSB,Roboto,sans-serif;color:#111';
    document.body.appendChild(host);
    const avg = rows.length ? (rows.reduce((s, r) => s + r.marks, 0) / rows.length).toFixed(2) : '-';
    const top = rows.length ? Math.max(...rows.map(r => r.marks)) : '-';
    for (let p = 0; p < pages; p++) {
      const chunk = rows.slice(p * per, (p + 1) * per);
      host.innerHTML = `<div style="padding:34px 40px;height:1123px;box-sizing:border-box;position:relative">
        <div style="text-align:center;border-bottom:2px solid #0f766e;padding-bottom:8px;margin-bottom:10px">
          <div style="font-size:22px;font-weight:700;color:#0f766e">${App.esc(App.settings().institution || '')}</div>
          <div style="font-size:18px;font-weight:700">${App.esc(exam.name)} — ফলাফল</div>
          <div style="font-size:13px;color:#444">তারিখ: ${App.esc(exam.date || '-')} &nbsp;•&nbsp; বিষয় কোড: ${App.esc(exam.subject || '-')} &nbsp;•&nbsp; প্রশ্ন: ${exam.qcount} &nbsp;•&nbsp; মোট নম্বর: ${App.fmt(exam.qcount * exam.pm)}
          &nbsp;•&nbsp; পরীক্ষার্থী: ${rows.length} &nbsp;•&nbsp; গড়: ${avg} &nbsp;•&nbsp; সর্বোচ্চ: ${top}</div></div>
        <table style="width:100%;border-collapse:collapse;font-size:13.5px">
          <thead><tr>${['ক্রম', 'রোল', 'শ্রেণি', 'গ্রুপ', 'সেট', 'সঠিক', 'ভুল', 'একাধিক', 'ফাঁকা', 'প্রাপ্ত নম্বর'].map(h => `<th style="background:#0f766e;color:#fff;padding:6px 4px;border:1px solid #0f766e">${h}</th>`).join('')}</tr></thead>
          <tbody>${chunk.map((r, i) => `<tr style="background:${i % 2 ? '#effaf8' : '#fff'}">${[r.seq, r.roll, r.cls, r.group, r.set, r.correct, r.wrong, r.multi, r.blank, `<b>${App.fmt(r.marks)}</b>`].map(v => `<td style="padding:5px 4px;border:1px solid #d5e3e1;text-align:center">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>
        <div style="position:absolute;bottom:22px;left:40px;right:40px;font-size:11px;color:#666;display:flex;justify-content:space-between"><span>OMR স্ক্যানার</span><span>পৃষ্ঠা ${p + 1} / ${pages}</span></div></div>`;
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const canvas = await html2canvas(host.firstElementChild, { scale: 2, backgroundColor: '#ffffff', logging: false });
      if (p) doc.addPage();
      doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
    }
    host.remove();
    await deliver(doc.output('blob'), safeName(exam.name) + '.pdf');
  }

  async function backup(data) {
    await deliver(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'omr-backup-' + new Date().toISOString().slice(0, 10) + '.json');
  }
  return { csv, xlsx, pdf, backup };
})();
