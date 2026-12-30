'use strict';
// Logika inti: baca ISO9660 + AFS, dan susun ISO baru tanpa memindahkan data apa pun.
const SEK = 2048;
const bytes = async (blob, off, len) => new Uint8Array(await blob.slice(off, off + len).arrayBuffer());
const le32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
const teks = b => { let s = ''; for (const c of b) { if (!c) break; s += String.fromCharCode(c); } return s; };

async function bacaISO(file) {
  const pvd = await bytes(file, 16 * SEK, SEK);
  if (pvd.length < SEK || teks(pvd.subarray(1, 6)) !== 'CD001') throw new Error('Ini bukan file ISO PS2 (ISO9660).');
  const dilihat = new Set();
  async function folder(lba, size, dalam) {
    const hasil = [];
    if (dalam > 8 || dilihat.has(lba) || size > 4e6) return hasil;
    dilihat.add(lba);
    const d = await bytes(file, lba * SEK, size);
    for (let p = 0; p < d.length;) {
      const n = d[p];
      if (!n) { p = (Math.floor(p / SEK) + 1) * SEK; continue; }
      const nl = d[p + 32];
      const nama = teks(d.subarray(p + 33, p + 33 + nl)).replace(/;\d+$/, '');
      const e = { nama, offset: le32(d, p + 2) * SEK, size: le32(d, p + 10), dir: !!(d[p + 25] & 2) };
      if (!(nl === 1 && d[p + 33] < 2)) {
        if (e.dir) e.anak = await folder(e.offset / SEK, e.size, dalam + 1);
        hasil.push(e);
      }
      p += n;
    }
    return hasil;
  }
  return folder(le32(pvd, 158), le32(pvd, 166), 0);
}

async function bacaAFS(file, awal, ukuran) {
  if (awal + ukuran > file.size) throw new Error('ISO terpotong / tidak lengkap.');
  const h = await bytes(file, awal, 8);
  if (teks(h) !== 'AFS') throw new Error('File ini bukan arsip AFS.');
  const jml = le32(h, 4);
  if (!jml || jml > 65535 || 16 + jml * 8 > ukuran) throw new Error('Daftar isi AFS rusak.');
  const toc = await bytes(file, awal + 8, jml * 8 + 8);
  const isi = [];
  for (let i = 0; i < jml; i++) {
    const offset = le32(toc, i * 8), size = le32(toc, i * 8 + 4);
    if (offset + size > ukuran) throw new Error('Daftar isi AFS rusak (file no. ' + (i + 1) + ').');
    isi.push({ no: i + 1, offset, size, max: 0, nama: '', namaPos: -1 });
  }
  // Tabel nama: penunjuknya ada setelah daftar isi, atau tepat sebelum file pertama.
  const pertama = Math.min(...isi.filter(e => e.offset).map(e => e.offset), ukuran);
  const calon = [[le32(toc, jml * 8), le32(toc, jml * 8 + 4)]];
  if (pertama >= 8 && pertama <= ukuran) {
    const t = await bytes(file, awal + pertama - 8, 8);
    calon.push([le32(t, 0), le32(t, 4)]);
  }
  let tabel = 0;
  for (const [o, s] of calon) {
    if (o >= pertama && s >= jml * 48 && o + s <= ukuran) {
      const t = await bytes(file, awal + o, jml * 48);
      isi.forEach((e, i) => {
        e.nama = teks(t.subarray(i * 48, i * 48 + 32));
        e.namaPos = o + i * 48 + 44;
        e.namaSize = le32(t, i * 48 + 44);
      });
      tabel = o;
      break;
    }
  }
  // MAX = jarak sampai data berikutnya (dibulatkan ke bawah tidak perlu: itu ruang asli).
  const batas = [...new Set(isi.filter(e => e.offset).map(e => e.offset).concat(tabel || [], ukuran))].sort((a, b) => a - b);
  const berikut = new Map(batas.map((o, i) => [o, batas[i + 1]]));
  for (const e of isi) {
    if (e.offset) e.max = (berikut.get(e.offset) || ukuran) - e.offset;
    if (!e.nama) e.nama = 'file_' + String(e.no).padStart(5, '0') + '.bin';
  }
  return { awal, ukuran, isi };
}

// Semua file yang berbagi tempat yang sama harus ikut diubah ukurannya.
const sekongsi = (afs, e) => afs.isi.filter(x => x.offset === e.offset);

function periksa(e, f) {
  if (!e.offset || !e.max) return 'slot kosong, tidak bisa diganti';
  if (!f.size) return 'file kosong (0 byte)';
  if (f.size > e.max) return 'kebesaran: ' + f.size + ' > MAX ' + e.max;
  return '';
}

// ganti: Map(offset -> Blob). Hasil: daftar tambalan {pos, data} pada ISO.
function tambalan(afs, ganti) {
  const hasil = [];
  for (const [offset, f] of ganti) {
    const grup = afs.isi.filter(e => e.offset === offset);
    const lama = Math.max(...grup.map(e => e.size));
    const salah = periksa(grup[0], f);
    if (salah) throw new Error(grup[0].nama + ': ' + salah);
    const nol = Math.max(0, Math.min(lama, grup[0].max) - f.size);
    hasil.push({ pos: afs.awal + offset, data: new Blob([f, new Uint8Array(nol)]) });
    for (const e of grup) {
      hasil.push({ pos: afs.awal + 8 + (e.no - 1) * 8 + 4, data: new Blob([u32(f.size)]) });
      // Ukuran di tabel nama hanya diubah jika memang menyimpan ukuran file.
      if (e.namaPos >= 0 && e.namaSize === e.size) hasil.push({ pos: afs.awal + e.namaPos, data: new Blob([u32(f.size)]) });
    }
  }
  return hasil.sort((a, b) => a.pos - b.pos);
}

// ISO baru = potongan ISO asli + tambalan. Ukuran ISO tidak berubah.
function susun(file, list) {
  const bagian = []; let p = 0;
  for (const t of list) {
    if (t.pos < p || t.pos + t.data.size > file.size) throw new Error('Tambalan tumpang tindih, dibatalkan.');
    bagian.push(file.slice(p, t.pos), t.data);
    p = t.pos + t.data.size;
  }
  bagian.push(file.slice(p));
  return bagian;
}

// Cocokkan banyak file berdasarkan nama. "12__core.dat" menunjuk ke NO. 12.
function cocokkan(afs, files) {
  const ok = [], gagal = [], dipakai = new Set();
  for (const f of files) {
    const m = /^(\d+)__(.+)$/.exec(f.name);
    const nama = (m ? m[2] : f.name).toLowerCase();
    let calon = afs.isi.filter(e => e.nama.toLowerCase() === nama);
    if (m) calon = calon.filter(e => e.no === +m[1]);
    let salah = !calon.length ? 'nama tidak ada di AFS' : calon.length > 1 ? 'nama ganda (NO. ' + calon.map(e => e.no).join(', ') + '), ubah jadi NOMOR__' + f.name : periksa(calon[0], f);
    if (!salah && dipakai.has(calon[0].offset)) salah = 'dobel untuk tempat yang sama';
    if (salah) gagal.push({ f, salah });
    else { dipakai.add(calon[0].offset); ok.push({ f, e: calon[0] }); }
  }
  return { ok, gagal };
}

// ZIP tanpa kompresi untuk ekspor banyak file.
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
async function buatZip(daftar) {
  const isi = [], pusat = []; let pos = 0;
  const rec = a => { const b = []; for (const [v, n] of a) for (let i = 0; i < n; i++) b.push((v >>> (8 * i)) & 255); return new Uint8Array(b); };
  for (const { nama, blob } of daftar) {
    let c = 0xFFFFFFFF;
    for (let o = 0; o < blob.size; o += 4 << 20) for (const x of await bytes(blob, o, 4 << 20)) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
    c = (c ^ 0xFFFFFFFF) >>> 0;
    const n = new TextEncoder().encode(nama);
    const umum = [[20, 2], [0x800, 2], [0, 2], [0, 4], [c, 4], [blob.size, 4], [blob.size, 4], [n.length, 2], [0, 2]];
    const lokal = rec([[0x04034b50, 4], ...umum]);
    pusat.push(rec([[0x02014b50, 4], [20, 2], ...umum, [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]]), n);
    isi.push(lokal, n, blob);
    pos += lokal.length + n.length + blob.size;
  }
  const pj = pusat.reduce((s, a) => s + a.length, 0);
  return new Blob([...isi, ...pusat, rec([[0x06054b50, 4], [0, 4], [daftar.length, 2], [daftar.length, 2], [pj, 4], [pos, 4], [0, 2]])], { type: 'application/zip' });
}

if (typeof module !== 'undefined') module.exports = { bacaISO, bacaAFS, sekongsi, periksa, tambalan, susun, cocokkan, buatZip };
