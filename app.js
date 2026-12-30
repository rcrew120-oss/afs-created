'use strict';
const SEBUT_NAMA = true; // ubah ke false kalau tidak mau suara "Made by NNOEL XD"
const $ = id => document.getElementById(id);
let iso = null, pohon = [], afs = null, namaAfs = '', handle = null;
const ganti = new Map(), pilih = new Set();

/* ---------- intro ---------- */
const video = $('video');
function tutupIntro() { video.pause(); speechSynthesis?.cancel(); $('intro').hidden = true; }
$('mulai').onclick = () => {
  $('mulai').hidden = true; $('lewati').hidden = false;
  let sudah = false;
  video.ontimeupdate = () => {
    if (sudah || video.currentTime < 1.6 || !SEBUT_NAMA || !window.speechSynthesis) return;
    sudah = true; video.volume = .3;
    const u = new SpeechSynthesisUtterance('Made by Noel, X D');
    u.lang = 'en-US'; u.rate = .85; u.pitch = .6;
    speechSynthesis.speak(u);
  };
  video.onended = () => setTimeout(tutupIntro, 700);
  video.play().catch(tutupIntro);
};
video.onerror = tutupIntro;
$('lewati').onclick = tutupIntro;

/* ---------- tema ---------- */
const simpanan = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
function tema(t) {
  document.documentElement.dataset.tema = t; simpanan('tema', t);
  $('saklar').textContent = t === 'terang' ? '☀️ GELAP: OFF' : '🌙 GELAP: ON';
  for (const b of $('tema').children) b.classList.toggle('aktif', b.dataset.t === t);
}
$('saklar').onclick = () => tema(document.documentElement.dataset.tema === 'terang' ? 'gelap' : 'terang');
$('tema').onclick = e => e.target.dataset.t && tema(e.target.dataset.t);
tema(simpanan('tema') || 'gelap');

/* ---------- umum ---------- */
function layar(id) {
  for (const s of document.querySelectorAll('section')) s.hidden = s.id !== id;
  scrollTo(0, 0);
}
document.querySelectorAll('[data-ke]').forEach(b => b.onclick = () => layar(b.dataset.ke));
function dialog(ikon, pesan, tombol = [['OK']]) {
  return new Promise(selesai => {
    $('ikon').textContent = ikon; $('pesan').textContent = pesan; $('aksi').textContent = '';
    for (const [label, nilai] of tombol) {
      const b = document.createElement('button'); b.textContent = label;
      b.onclick = () => { $('dlg').close(); selesai(nilai ?? true); };
      $('aksi').append(b);
    }
    $('dlg').oncancel = () => selesai(false);
    if ($('dlg').open) $('dlg').close();
    $('dlg').showModal();
  });
}
const sukses = p => { navigator.vibrate?.(80); return dialog('✅', p); };
function gagal(p) {
  navigator.vibrate?.([300, 100, 300]);
  $('dlg').classList.remove('getar'); void $('dlg').offsetWidth; $('dlg').classList.add('getar');
  return dialog('❌', p);
}
const sibuk = p => { $('sibuk').hidden = !p; $('sibuk').textContent = p || ''; };
function pilihFile(banyak, accept = '') {
  return new Promise(ok => {
    const i = $('pilih'); i.value = ''; i.multiple = banyak; i.accept = accept;
    i.onchange = () => ok([...i.files]); i.click();
  });
}
function unduh(blob, nama) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nama; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 600000);
}
function segarkan() {
  $('simpan').disabled = $('simpanMod').disabled = !ganti.size;
  $('keIsi').hidden = !iso;
  $('status').textContent = iso ? iso.name + ' • ' + ganti.size + ' file diganti (belum disimpan)' : 'Belum ada ISO dibuka.';
}
onbeforeunload = e => { if (ganti.size) e.preventDefault(); };

/* ---------- buka ISO ---------- */
async function muat(file) {
  const p = await bacaISO(file);
  iso = file; pohon = p; afs = null; ganti.clear(); pilih.clear();
  segarkan(); gambarPohon();
}
$('buka').onclick = async () => {
  if (ganti.size && !await dialog('⚠️', 'Ada perubahan belum disimpan. Buang?', [['Buang', true], ['Batal', false]])) return;
  try {
    let f, h = null;
    if (window.showOpenFilePicker) { [h] = await showOpenFilePicker(); f = await h.getFile(); }
    else [f] = await pilihFile(false);
    if (!f) return;
    await muat(f); handle = h; layar('layarIso');
  } catch (e) { if (e.name !== 'AbortError') gagal('GAGAL membuka ISO\n' + e.message); }
};
$('keIsi').onclick = () => layar('layarIso');

function gambarPohon() {
  $('namaIso').textContent = iso.name;
  $('pohon').textContent = '';
  const isi = (list, wadah) => list.forEach(e => {
    const b = document.createElement('button');
    b.textContent = (e.dir ? '📁 ' : '📄 ') + e.nama;
    wadah.append(b);
    if (e.dir) {
      const d = document.createElement('div'); d.hidden = true; d.style.marginLeft = '18px';
      wadah.append(d); isi(e.anak, d); b.onclick = () => d.hidden = !d.hidden;
    } else b.onclick = () => bukaFile(e);
  });
  isi(pohon, $('pohon'));
}
async function bukaFile(e) {
  if (/\.afs$/i.test(e.nama)) {
    try {
      if (!afs || namaAfs !== e.nama) {
        if (ganti.size) return gagal('Simpan atau batalkan dulu perubahan di ' + namaAfs);
        sibuk('Membaca ' + e.nama + '...');
        afs = await bacaAFS(iso, e.offset, e.size); namaAfs = e.nama; pilih.clear();
      }
      sibuk(); $('judulAfs').textContent = namaAfs + ' (' + afs.isi.length + ' file)';
      layar('layarAfs'); gambarTabel();
    } catch (x) { sibuk(); gagal(x.message); }
  } else if (await dialog('📄', e.nama + '\n' + e.size + ' byte', [['📤 Ekspor', true], ['Tutup', false]])) {
    unduh(iso.slice(e.offset, e.offset + e.size), e.nama);
  }
}

/* ---------- tabel AFS ---------- */
const dataFile = e => ganti.get(e.offset) || iso.slice(afs.awal + e.offset, afs.awal + e.offset + e.size);
const panjang = e => ganti.has(e.offset) ? ganti.get(e.offset).size : e.size;
const tampil = () => { const q = $('cari').value.trim().toLowerCase(); return afs.isi.filter(e => !q || e.nama.toLowerCase().includes(q)); };
function gambarTabel() {
  const f = document.createDocumentFragment();
  for (const e of tampil()) {
    const tr = document.createElement('tr'); tr.dataset.no = e.no;
    if (ganti.has(e.offset)) tr.className = 'diganti';
    const c = document.createElement('input'); c.type = 'checkbox'; c.checked = pilih.has(e.no);
    tr.insertCell().append(c);
    for (const v of [e.no, e.nama, panjang(e), e.max]) tr.insertCell().textContent = v;
    f.append(tr);
  }
  $('tabel').textContent = ''; $('tabel').append(f);
}
$('cari').oninput = () => { $('semua').checked = false; gambarTabel(); };
$('semua').onchange = () => { for (const e of tampil()) $('semua').checked ? pilih.add(e.no) : pilih.delete(e.no); gambarTabel(); };
$('tabel').onclick = async ev => {
  const tr = ev.target.closest('tr'); if (!tr) return;
  const e = afs.isi[tr.dataset.no - 1];
  if (ev.target.type === 'checkbox') { ev.target.checked ? pilih.add(e.no) : pilih.delete(e.no); return; }
  const tombol = [['📥 Ganti / Import', 'ganti'], ['📤 Ekspor', 'ekspor']];
  if (ganti.has(e.offset)) tombol.push(['↩ Batalkan', 'batal']);
  tombol.push(['Tutup', '']);
  const a = await dialog('📄', e.no + '. ' + e.nama + '\nLENGTH: ' + panjang(e) + '\nMAX: ' + e.max, tombol);
  if (a === 'ekspor') unduh(dataFile(e), e.nama);
  if (a === 'batal') ganti.delete(e.offset);
  if (a === 'ganti') {
    const [f] = await pilihFile(false); if (!f) return;
    const salah = periksa(e, f);
    if (salah) return gagal('GAGAL\n' + e.nama + ': ' + salah);
    if (f.name.toLowerCase() !== e.nama.toLowerCase() &&
        !await dialog('⚠️', 'Nama beda:\n' + f.name + '  →  ' + e.nama + '\nTetap ganti?', [['Ganti', true], ['Batal', false]])) return;
    ganti.set(e.offset, f);
    sukses('SUKSES GANTI\n' + e.nama + ' → ' + f.size + ' byte\nJangan lupa SIMPAN.');
  }
  segarkan(); gambarTabel();
};
$('importBanyak').onclick = async () => {
  const files = await pilihFile(true); if (!files.length) return;
  const { ok, gagal: g } = cocokkan(afs, files);
  for (const { f, e } of ok) ganti.set(e.offset, f);
  segarkan(); gambarTabel();
  const laporan = 'Sukses: ' + ok.length + ' file\nGagal: ' + g.length + ' file' +
    g.map(x => '\n• ' + x.f.name + ': ' + x.salah).join('');
  g.length ? gagal((ok.length ? 'SEBAGIAN GAGAL\n' : 'GAGAL\n') + laporan) : sukses('SUKSES GANTI\n' + laporan);
};
$('ekspor').onclick = async () => {
  const list = afs.isi.filter(e => pilih.has(e.no));
  if (!list.length) return gagal('Centang dulu file yang mau diekspor.');
  if (list.length === 1) return unduh(dataFile(list[0]), list[0].nama);
  if (list.length > 65000 || list.reduce((s, e) => s + panjang(e), 0) > 500e6) return gagal('Terlalu besar. Pilih maksimal sekitar 500 MB sekali ekspor.');
  const hitung = {};
  for (const e of afs.isi) hitung[e.nama.toLowerCase()] = (hitung[e.nama.toLowerCase()] || 0) + 1;
  sibuk('Membuat ZIP ' + list.length + ' file...');
  try {
    unduh(await buatZip(list.map(e => ({ nama: (hitung[e.nama.toLowerCase()] > 1 ? e.no + '__' : '') + e.nama, blob: dataFile(e) }))), 'ekspor_afs.zip');
    sibuk(); sukses('SUKSES EKSPOR ' + list.length + ' file (ekspor_afs.zip)');
  } catch (x) { sibuk(); gagal(x.message); }
};
$('batalSemua').onclick = () => { ganti.clear(); segarkan(); gambarTabel(); };

/* ---------- simpan ---------- */
async function tulis(w, data, pos, label) {
  const POTONG = 8 << 20;
  for (let o = 0; o < data.size; o += POTONG) {
    await w.write({ type: 'write', position: pos + o, data: data.slice(o, o + POTONG) });
    if (label) sibuk(label + ' ' + Math.floor(o / data.size * 100) + '%\nJangan tutup aplikasi!');
  }
}
$('simpan').onclick = async () => {
  if (!handle) return gagal('Browser ini tidak bisa menimpa ISO asli.\nPakai "SIMPAN ISO _mod.iso", atau buka aplikasi di Chrome terbaru.');
  if (!await dialog('⚠️', 'ISO ASLI akan diubah. Sudah punya cadangan?\nButuh ruang kosong minimal sebesar ISO.', [['Sudah, simpan', true], ['Batal', false]])) return;
  let w;
  try {
    const list = tambalan(afs, ganti); susun(iso, list);
    if (await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Izin tulis ditolak.');
    sibuk('Menyiapkan salinan aman...\nJangan tutup aplikasi!');
    w = await handle.createWritable({ keepExistingData: true });
    for (const t of list) await tulis(w, t.data, t.pos);
    sibuk('Menyelesaikan...\nJangan tutup aplikasi!');
    await w.close(); w = null;
    await muat(await handle.getFile()); layar('beranda');
    sibuk(); sukses('SUKSES disimpan ke ISO asli.');
  } catch (e) {
    await w?.abort().catch(() => {});
    sibuk(); gagal('GAGAL menyimpan\n' + e.message);
  }
};
$('simpanMod').onclick = async () => {
  const nama = iso.name.replace(/\.iso$/i, '') + '_mod.iso';
  let w;
  try {
    const bagian = susun(iso, tambalan(afs, ganti));
    if (!window.showSaveFilePicker) {
      unduh(new Blob(bagian), nama);
      return dialog('⬇️', 'Unduhan ' + nama + ' dimulai. Cek folder Download dan pastikan ukurannya ' + iso.size + ' byte.');
    }
    const tujuan = await showSaveFilePicker({ suggestedName: nama });
    if (handle && await handle.isSameEntry(tujuan)) return gagal('Jangan pilih ISO asli. Pakai nama _mod.iso.');
    w = await tujuan.createWritable();
    const semua = new Blob(bagian);
    await tulis(w, semua, 0, 'Menyimpan ' + nama);
    await w.close(); w = null;
    if ((await tujuan.getFile()).size !== iso.size) throw new Error('Ukuran hasil tidak sama. Cek ruang penyimpanan.');
    sibuk(); sukses('SUKSES disimpan: ' + nama);
  } catch (e) {
    await w?.abort().catch(() => {});
    sibuk(); if (e.name !== 'AbortError') gagal('GAGAL menyimpan\n' + e.message);
  }
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
