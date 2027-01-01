const URL_SKRIP = "https://script.google.com/macros/s/AKfycbyEvKsXdOeoV8wfdFXd-2Tv4rifqxjJAzaddK4suT3intEIRcpRDkX8Xqp8rfxBErt3yw/exec";
const POLL_MS = 15000;
const URUTAN_JENIS = ["BELAJAR", "IBADAH SUNNAH", "HIDUP SEHAT"];
const PILIHAN_JENIS = ["BELAJAR", "IBADAH SUNNAH", "HIDUP SEHAT"];
const PILIHAN_WAKTU = ["1. PAGI", "2. SIANG", "3. SORE", "4. MALAM", "KONDISIONAL"];
const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

let dataAplikasi = null;
let profilAktif = "";
let tipeGrafikRekap = "bar";
let chartBulanan = null;
let timerPolling = null;
let timerSinkronisasi = null;
let sedangMemuatData = false;
let penulisanAktif = 0;
let antreanPenulisan = Promise.resolve();
let versiCentang = 0;
const centangTertunda = new Map();
const timerCentang = new Map();

const inputNama = document.getElementById("inputNama");
const pesanLogin = document.getElementById("pesanLogin");
const pilihBulan = document.getElementById("pilihBulan");
const pilihTanggal = document.getElementById("pilihTanggal");
const pilihModeRekap = document.getElementById("pilihModeRekap");
const statusKoneksi = document.getElementById("statusKoneksi");
const inputPengingat = document.getElementById("inputPengingat");
const statusSalin = document.getElementById("statusSalin");
const statusTarget = document.getElementById("statusTarget");

let daftarPengingatEsok = [];
let daftarTargetHariIni = [];

// Set bulan & tanggal awal sesuai hari ini
const sekarang = new Date();
pilihBulan.value = String(sekarang.getMonth());

function isiPilihanTanggal() {
  const prev = Number(pilihTanggal.value) || sekarang.getDate();
  const bulan = Number(pilihBulan.value);
  const jumlahHari = new Date(sekarang.getFullYear(), bulan + 1, 0).getDate();
  pilihTanggal.innerHTML = "";

  for (let tgl = 1; tgl <= jumlahHari; tgl++) {
    const opt = document.createElement("option");
    opt.value = String(tgl);
    opt.textContent = String(tgl);
    pilihTanggal.appendChild(opt);
  }
  pilihTanggal.value = String(Math.min(prev, jumlahHari));
}
isiPilihanTanggal();

function kunciTanggal(tanggal) {
  const tahun = tanggal.getFullYear();
  const bulan = String(tanggal.getMonth() + 1).padStart(2, "0");
  const hari = String(tanggal.getDate()).padStart(2, "0");
  return `${tahun}-${bulan}-${hari}`;
}

function tanggalTerpilih() {
  return new Date(
    sekarang.getFullYear(),
    Number(pilihBulan.value),
    Number(pilihTanggal.value)
  );
}

function kunciPengingat(tanggal) {
  return `pengingat_esok_${profilAktif}_${kunciTanggal(tanggal)}`;
}

function kunciTargetTambahan(tanggal) {
  return `target_tambahan_${profilAktif}_${kunciTanggal(tanggal)}`;
}

function kunciPengingatLama() {
  return `pengingat_esok_${profilAktif || "default"}`;
}

function idCatatanBaru() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function bacaDaftarPengingat(raw) {
  if (!raw) return [];
  let daftar;
  try {
    const parsed = JSON.parse(raw);
    daftar = Array.isArray(parsed) ? parsed : raw.split(/\r?\n/);
  } catch {
    daftar = raw.split(/\r?\n/);
  }

  return daftar.map(item => {
    if (typeof item === "string") {
      return { id: idCatatanBaru(), text: item.trim() };
    }
    return {
      id: String(item.id || idCatatanBaru()),
      text: String(item.text || "").trim()
    };
  }).filter(item => item.text);
}

function simpanDaftarPengingat() {
  localStorage.setItem(kunciPengingat(tanggalTerpilih()), JSON.stringify(daftarPengingatEsok));
}

function bacaStatusTarget(tanggal) {
  const raw = localStorage.getItem(kunciTargetTambahan(tanggal));
  if (!raw) return { checked: {}, manual: [] };
  try {
    const state = JSON.parse(raw);
    return {
      checked: state.checked && typeof state.checked === "object" ? state.checked : {},
      manual: Array.isArray(state.manual) ? state.manual : []
    };
  } catch {
    statusTarget.textContent = "Data target tersimpan tidak dapat dibaca.";
    return { checked: {}, manual: [] };
  }
}

function simpanDaftarTarget() {
  const checked = {};
  const manual = [];
  daftarTargetHariIni.forEach(item => {
    if (item.source === "pengingat") {
      checked[item.reminderId] = item.checked;
    } else {
      manual.push({ id: item.id, text: item.text, checked: item.checked });
    }
  });
  localStorage.setItem(
    kunciTargetTambahan(tanggalTerpilih()),
    JSON.stringify({ checked, manual })
  );
}

function muatCatatanTanggal() {
  if (!profilAktif) return;
  const tanggal = tanggalTerpilih();
  const keyPengingat = kunciPengingat(tanggal);
  const dataPengingat = localStorage.getItem(keyPengingat);

  if (dataPengingat !== null) {
    daftarPengingatEsok = bacaDaftarPengingat(dataPengingat);
  } else {
    const dataLama = localStorage.getItem(kunciPengingatLama());
    daftarPengingatEsok = bacaDaftarPengingat(dataLama);
    if (daftarPengingatEsok.length) simpanDaftarPengingat();
  }
  renderDaftarPengingat();

  const kemarin = new Date(tanggal);
  kemarin.setDate(kemarin.getDate() - 1);
  const pengingatKemarin = bacaDaftarPengingat(
    localStorage.getItem(kunciPengingat(kemarin))
  );
  const status = bacaStatusTarget(tanggal);
  const targetDariPengingat = pengingatKemarin.map(item => ({
    id: `pengingat-${item.id}`,
    reminderId: item.id,
    text: item.text,
    checked: Boolean(status.checked[item.id]),
    source: "pengingat"
  }));
  const targetManual = status.manual.map(item => ({
    id: String(item.id || idCatatanBaru()),
    text: String(item.text || "").trim(),
    checked: Boolean(item.checked),
    source: "manual"
  })).filter(item => item.text);
  daftarTargetHariIni = [...targetDariPengingat, ...targetManual];
  renderDaftarTarget();
}

function renderDaftarPengingat() {
  const daftar = document.getElementById("daftarPengingat");
  daftar.innerHTML = "";
  daftarPengingatEsok.forEach(item => {
    const baris = document.createElement("li");
    baris.className = "item-catatan";
    const teks = document.createElement("span");
    teks.className = "teks-catatan";
    teks.textContent = item.text;
    const hapus = document.createElement("button");
    hapus.type = "button";
    hapus.className = "tombol-hapus-catatan";
    hapus.textContent = "Hapus";
    hapus.setAttribute("aria-label", `Hapus pengingat ${item.text}`);
    hapus.addEventListener("click", () => {
      daftarPengingatEsok = daftarPengingatEsok.filter(pengingat => pengingat.id !== item.id);
      simpanDaftarPengingat();
      renderDaftarPengingat();
    });
    baris.append(teks, hapus);
    daftar.appendChild(baris);
  });
  statusSalin.textContent = daftarPengingatEsok.length
    ? `${daftarPengingatEsok.length} pengingat tersimpan di perangkat ini.`
    : "Belum ada pengingat.";
}

function renderDaftarTarget() {
  const daftar = document.getElementById("daftarTargetHariIni");
  daftar.innerHTML = "";
  daftarTargetHariIni.forEach(item => {
    const baris = document.createElement("li");
    baris.className = "item-catatan item-target";
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.checked;
    const teks = document.createElement("span");
    teks.className = "teks-catatan";
    teks.textContent = item.text;
    checkbox.addEventListener("change", () => {
      item.checked = checkbox.checked;
      simpanDaftarTarget();
    });
    label.append(checkbox, teks);
    baris.appendChild(label);

    if (item.source === "manual") {
      const hapus = document.createElement("button");
      hapus.type = "button";
      hapus.className = "tombol-hapus-catatan";
      hapus.textContent = "Hapus";
      hapus.setAttribute("aria-label", `Hapus target ${item.text}`);
      hapus.addEventListener("click", () => {
        daftarTargetHariIni = daftarTargetHariIni.filter(target => target.id !== item.id);
        simpanDaftarTarget();
        renderDaftarTarget();
      });
      baris.appendChild(hapus);
    }
    daftar.appendChild(baris);
  });
  statusTarget.textContent = daftarTargetHariIni.length
    ? `${daftarTargetHariIni.length} target tambahan. Tidak masuk rekap aktivitas.`
    : "Belum ada target tambahan.";
}

function analisaBerdasarkanPersentase(persen) {
  const namaProfil = profilAktif === "semesta" ? "semesta" : "Keiyona";
  if (persen >= 90) {
    return {
      kategori: "Sangat Baik / Konsisten",
      saran: `Kamu keren euy, bismillah istiqomah, Dia pasti bangga denganmu ${namaProfil}, jangan lupa self reward atau sekedar pamer ke Dia wkwk`
    };
  }
  if (persen >= 80) {
    return {
      kategori: "Baik / Optimal",
      saran: `Uhuyy baguss, semoga lebih ditingkatkan lagi yaaa ${namaProfil}, jangan mau kalah dari Dia hehe`
    };
  }
  if (persen >= 65) {
    return {
      kategori: "Cukup Baik / Terjaga",
      saran: `Okelah tak masalah, harus lebih semangat lagi yaa ${namaProfil}, Dia kalau tau kamu kalah nanti ketawa wkwk sambil kirim stiker mukamu`
    };
  }
  if (persen >= 50) {
    return {
      kategori: "Sedang / Fluktuatif",
      saran: `Mulai turun nih, ada apa euy ? mau cerita ${namaProfil} ? Dia pasti dengerin kamu cerita soalnya kiwkiw`
    };
  }
  if (persen >= 35) {
    return {
      kategori: "Kurang / Perlu Perbaikan",
      saran: `Kamu kenapa ? ada masalah atau kesibukan lain ? yuk semangat yukk ${namaProfil}, Dia juga gamau kalah tuhh`
    };
  }
  if (persen >= 15) {
    return {
      kategori: "Rendah / Kritis",
      saran: "Butuh penyemangat atau istirahat kah ini ? Kalau lagi capek, barangkali emang butuh istirahat sebentar, atau jangan jangan kamu butuh Dia ? wkwk"
    };
  }
  return {
    kategori: "Belum Terlaksana / Jeda",
    saran: `Aduhhh, ini tingkat terendah sih ${namaProfil}, ada apa ? Kalau sampe disini dia bukan ketawa sih, tapi kecewa`
  };
}

function namaProfilTampilan(profil = profilAktif) {
  return profil === "semesta" ? "Semesta" : profil;
}

function normalisasiJenis(raw) {
  const v = String(raw || "").trim().toUpperCase();
  if (v.includes("SEHAT")) return "HIDUP SEHAT";
  if (v.includes("IBADAH") || v.includes("SUNNAH")) return "IBADAH SUNNAH";
  return "BELAJAR";
}

function setStatusKoneksi(teks, warna = "#1d4ed8", bg = "#dbeafe") {
  statusKoneksi.textContent = teks;
  statusKoneksi.style.color = warna;
  statusKoneksi.style.background = bg;
}

document.getElementById("formIdentitas").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nama = inputNama.value;
  if (!nama) return;

  profilAktif = nama;
  pesanLogin.style.color = "#2563eb";
  pesanLogin.textContent = "Menghubungkan ke Google Sheets...";

  const ok = await muatData(true);
  if (ok) {
    const semestaDipilih = profilAktif === "semesta";
    const namaProfil = namaProfilTampilan();
    const judul = semestaDipilih ? "Semesta 🌍" : "Keiyona 💫";
    const ikonProfil = document.getElementById("ikonProfil");
    ikonProfil.querySelector("span").textContent = semestaDipilih ? "🌍" : "⭐";
    ikonProfil.className = `ikon-profil ${semestaDipilih ? "semesta" : "keiyona"}`;
    ikonProfil.setAttribute(
      "aria-label",
      semestaDipilih
        ? "Semesta. Tekan untuk memutar ikon bumi"
        : `Animasi ${namaProfil}. Tekan untuk melihat efek`
    );
    document.getElementById("judulUtama").textContent = semestaDipilih ? "Semesta" : judul;
    document.title = judul;
    document.getElementById("infoSiswa").textContent = `Profil: ${namaProfil}`;
    document.getElementById("bagianLogin").classList.add("tersembunyi");
    document.getElementById("bagianUtama").classList.remove("tersembunyi");
    muatCatatanTanggal();
    mulaiPolling();
  }
});

const ikonProfil = document.getElementById("ikonProfil");
ikonProfil.addEventListener("click", () => {
  ikonProfil.classList.remove("dipicu");
  void ikonProfil.offsetWidth;
  ikonProfil.classList.add("dipicu");
});
ikonProfil.addEventListener("animationend", event => {
  if (event.animationName === "putar-bumi" || event.animationName === "tekan-bintang") {
    ikonProfil.classList.remove("dipicu");
  }
});

document.getElementById("tombolKeluar").addEventListener("click", () => {
  clearInterval(timerPolling);
  inputNama.value = "";
  document.title = "To Do List 🌌💫";
  document.getElementById("bagianUtama").classList.add("tersembunyi");
  document.getElementById("bagianLogin").classList.remove("tersembunyi");
});

function mulaiPolling() {
  clearInterval(timerPolling);
  timerPolling = setInterval(() => {
    if (!sedangMemuatData && penulisanAktif === 0 &&
        document.visibilityState === "visible" && profilAktif) {
      muatData(false);
    }
  }, POLL_MS);
}

function checklistBerubah(dataLama, dataBaru, tanggal) {
  if (!dataLama) return true;
  const lama = dataLama.aktivitas || [];
  const baru = dataBaru.aktivitas || [];
  if (lama.length !== baru.length) return true;

  return baru.some((item, index) => {
    const sebelumnya = lama[index];
    return !sebelumnya ||
      Number(sebelumnya.row) !== Number(item.row) ||
      sebelumnya.aktifitas !== item.aktifitas ||
      normalisasiJenis(sebelumnya.jenis) !== normalisasiJenis(item.jenis) ||
      sebelumnya.waktu !== item.waktu ||
      Number(sebelumnya.hari?.[tanggal] || 0) !== Number(item.hari?.[tanggal] || 0);
  });
}

function terapkanCentangTertunda(data) {
  const aktivitas = data.aktivitas || [];
  centangTertunda.forEach((pending, key) => {
    if (pending.profil !== data.nama) return;
    const item = aktivitas.find(kegiatan => Number(kegiatan.row) === pending.row);
    if (!item) {
      centangTertunda.delete(key);
      clearTimeout(timerCentang.get(key));
      timerCentang.delete(key);
      return;
    }

    const sudahTersimpan = Number(item.hari?.[pending.tanggal] || 0) === 1;
    if (sudahTersimpan === pending.dicentang) {
      centangTertunda.delete(key);
      clearTimeout(timerCentang.get(key));
      timerCentang.delete(key);
    } else {
      item.hari[pending.tanggal] = pending.dicentang ? 1 : 0;
    }
  });
}

function jadwalkanSinkronisasiSetelahSimpan() {
  clearTimeout(timerSinkronisasi);
  timerSinkronisasi = setTimeout(() => {
    if (penulisanAktif > 0 || sedangMemuatData) {
      jadwalkanSinkronisasiSetelahSimpan();
      return;
    }
    muatData(false);
  }, 500);
}

function updateRingkasanHarian() {
  const tanggal = Number(pilihTanggal.value);
  const aktivitas = dataAplikasi?.aktivitas || [];
  const selesai = aktivitas.filter(item => Number(item.hari?.[tanggal] || 0) === 1).length;
  const persen = aktivitas.length ? Math.round((selesai / aktivitas.length) * 100) : 0;
  document.getElementById("ringkasanHarian").textContent =
    `${selesai}/${aktivitas.length} (${persen}%)`;
}

async function muatData(tampilkanErrorLogin = false) {
  if (!profilAktif) return false;
  while (sedangMemuatData) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (!profilAktif) return false;
  sedangMemuatData = true;
  setStatusKoneksi("Sinkronisasi...");

  try {
    const url = `${URL_SKRIP}?nama=${encodeURIComponent(profilAktif)}&_=${Date.now()}`;
    const res = await fetch(url);
    const json = await res.json();

    if (!json.ok && json.error) {
      setStatusKoneksi("Error Sheet", "#991b1b", "#fee2e2");
      if (tampilkanErrorLogin) {
        pesanLogin.style.color = "red";
        pesanLogin.textContent = json.error;
      }
      return false;
    }

    terapkanCentangTertunda(json);
    const renderChecklist = checklistBerubah(dataAplikasi, json, Number(pilihTanggal.value));
    dataAplikasi = json;
    if (renderChecklist) renderChecklist3Kolom();
    renderRekapitulasi();
    setStatusKoneksi("Tersinkron", "#166534", "#dcfce7");
    return true;
  } catch (err) {
    setStatusKoneksi("Gagal sync", "#991b1b", "#fee2e2");
    if (tampilkanErrorLogin) {
      pesanLogin.style.color = "red";
      pesanLogin.textContent = "Gagal terhubung ke Google Sheets. Cek deployment /exec.";
    }
    return false;
  } finally {
    sedangMemuatData = false;
  }
}

async function kirimAksiSheet(payload, verifikasi = null, profil = profilAktif) {
  penulisanAktif++;
  const pesan = document.getElementById("pesanStatus");
  pesan.style.color = "#2563eb";
  pesan.textContent = "Menyimpan perubahan ke Google Sheets...";
  setStatusKoneksi("Menyimpan...");
  let berhasil = false;

  try {
    const request = antreanPenulisan.then(() => fetch(URL_SKRIP, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ nama: profil, ...payload })
    }));
    antreanPenulisan = request.catch(() => {});
    await request;

    if (verifikasi) {
      await antreanPenulisan;
      await new Promise(resolve => setTimeout(resolve, 300));
      const berhasilDimuat = await muatData(false);
      if (!berhasilDimuat || !verifikasi()) {
        throw new Error("Perubahan belum terlihat di sheet. Periksa deployment Apps Script.");
      }
    }

    berhasil = true;
    return true;
  } catch (err) {
    pesan.style.color = "#991b1b";
    pesan.textContent = err.message || "Gagal mengirim ke Google Sheets.";
    setStatusKoneksi("Gagal kirim", "#991b1b", "#fee2e2");
    return false;
  } finally {
    penulisanAktif--;
    if (penulisanAktif === 0) {
      if (berhasil) {
        pesan.style.color = "#166534";
        pesan.textContent = verifikasi
          ? "Kegiatan berhasil diperbarui di Google Sheets."
          : "Perubahan terkirim ke Google Sheets.";
      }
      jadwalkanSinkronisasiSetelahSimpan();
    }
  }
}

function renderChecklist3Kolom() {
  if (!dataAplikasi) return;
  const tanggal = Number(pilihTanggal.value);
  const bulan = NAMA_BULAN[Number(pilihBulan.value)];
  document.getElementById("labelTanggal").textContent = `${tanggal} ${bulan}`;

  const kelompok = {
    "BELAJAR": [],
    "IBADAH SUNNAH": [],
    "HIDUP SEHAT": []
  };

  (dataAplikasi.aktivitas || []).forEach(item => {
    const jenis = normalisasiJenis(item.jenis);
    kelompok[jenis].push(item);
  });

  const wadah = document.getElementById("wadahCentang");
  wadah.innerHTML = "";

  URUTAN_JENIS.forEach(jenis => {
    const blok = document.createElement("div");
    blok.className = "blok-kategori";
    blok.innerHTML = `<div class="judul-kategori">${jenis}</div>`;

    kelompok[jenis].forEach(item => {
      const checked = Number(item.hari?.[tanggal] || 0) === 1;

      const baris = document.createElement("div");
      baris.className = "item-aktivitas";

      const label = document.createElement("label");
      label.className = "item-centang";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;

      const meta = document.createElement("div");
      meta.className = "meta-centang";
      const namaAktivitas = document.createElement("span");
      namaAktivitas.textContent = item.aktifitas;
      meta.appendChild(namaAktivitas);

      cb.addEventListener("change", () => {
        const sebelumnya = Number(item.hari?.[tanggal] || 0) === 1;
        const dicentang = cb.checked;
        const row = Number(item.row);
        const profil = profilAktif;
        const keyCentang = `${profil}:${row}:${tanggal}`;
        const versi = ++versiCentang;

        item.hari[tanggal] = dicentang ? 1 : 0;
        if (Number.isInteger(row)) {
          centangTertunda.set(keyCentang, { profil, row, tanggal, dicentang, versi });
        }
        updateRingkasanHarian();
        renderRekapitulasi();

        clearTimeout(timerCentang.get(keyCentang));
        timerCentang.set(keyCentang, setTimeout(async () => {
          timerCentang.delete(keyCentang);
          const pending = centangTertunda.get(keyCentang);
          if (!pending || pending.versi !== versi) return;

          const berhasil = await kirimAksiSheet({
            action: "toggle",
            tanggal,
            aktifitas: item.aktifitas,
            jenis,
            done: dicentang
          }, null, profil);
          const pendingTerbaru = centangTertunda.get(keyCentang);
          if (!berhasil && pendingTerbaru?.versi === versi) {
            centangTertunda.delete(keyCentang);
            item.hari[tanggal] = sebelumnya ? 1 : 0;
            cb.checked = sebelumnya;
            if (profilAktif === profil) {
              updateRingkasanHarian();
              renderRekapitulasi();
            }
          }
        }, 180));
      });

      label.appendChild(cb);
      label.appendChild(meta);
      const tombolEdit = document.createElement("button");
      tombolEdit.type = "button";
      tombolEdit.className = "tombol-edit";
      tombolEdit.textContent = "Edit";
      tombolEdit.setAttribute("aria-label", `Edit kegiatan ${item.aktifitas}`);
      tombolEdit.addEventListener("click", () => mulaiEditAktivitas(item, baris));

      baris.append(label, tombolEdit);
      blok.appendChild(baris);
    });

    wadah.appendChild(blok);
  });

  updateRingkasanHarian();
}

function buatPilihanEdit(label, pilihan, nilaiTerpilih) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  pilihan.forEach(nilai => {
    const option = document.createElement("option");
    option.value = nilai;
    option.textContent = nilai;
    select.appendChild(option);
  });
  select.value = nilaiTerpilih;
  return select;
}

function mulaiEditAktivitas(item, baris) {
  if (baris.querySelector(".form-edit-aktivitas")) return;

  const form = document.createElement("form");
  form.className = "form-edit-aktivitas";

  const inputNama = document.createElement("input");
  inputNama.type = "text";
  inputNama.value = item.aktifitas;
  inputNama.maxLength = 200;
  inputNama.required = true;
  inputNama.setAttribute("aria-label", "Nama kegiatan");

  const pilihJenis = buatPilihanEdit("Jenis kegiatan", PILIHAN_JENIS, normalisasiJenis(item.jenis));
  const pilihWaktu = buatPilihanEdit("Waktu kegiatan", PILIHAN_WAKTU, item.waktu || "KONDISIONAL");

  const aksi = document.createElement("div");
  aksi.className = "aksi-edit";
  const tombolSimpan = document.createElement("button");
  tombolSimpan.type = "submit";
  tombolSimpan.className = "tombol-aksi";
  tombolSimpan.textContent = "Simpan";
  const tombolBatal = document.createElement("button");
  tombolBatal.type = "button";
  tombolBatal.className = "tombol-sekunder";
  tombolBatal.textContent = "Batal";
  tombolBatal.addEventListener("click", () => form.remove());
  aksi.append(tombolSimpan, tombolBatal);
  form.append(inputNama, pilihJenis, pilihWaktu, aksi);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const aktifitas = inputNama.value.trim();
    if (!aktifitas) {
      inputNama.focus();
      return;
    }

    tombolSimpan.disabled = true;
    const row = Number(item.row);
    const jenis = pilihJenis.value;
    const waktu = pilihWaktu.value;
    const tersimpan = await kirimAksiSheet(
      { action: "edit", row, sebelumnya: item.aktifitas, aktifitas, jenis, waktu },
      () => (dataAplikasi?.aktivitas || []).some(updatedItem =>
        Number(updatedItem.row) === row &&
        updatedItem.aktifitas === aktifitas &&
        updatedItem.jenis === jenis &&
        updatedItem.waktu === waktu
      )
    );
    if (!tersimpan) tombolSimpan.disabled = false;
  });

  baris.appendChild(form);
  inputNama.focus();
  inputNama.select();
}

function renderRekapitulasi() {
  if (!dataAplikasi) return;
  const bulanIdx = Number(pilihBulan.value);
  const namaBulan = NAMA_BULAN[bulanIdx];
  const tanggal = Number(pilihTanggal.value);
  const jumlahHari = new Date(sekarang.getFullYear(), bulanIdx + 1, 0).getDate();
  const aktivitas = dataAplikasi.aktivitas || [];
  const jumlahPerHari = Array.from({ length: jumlahHari }, (_, index) =>
    aktivitas.reduce((jumlah, item) => jumlah + (Number(item.hari?.[index + 1] || 0) === 1 ? 1 : 0), 0)
  );
  const persenPerTanggal = jumlahPerHari.map(jumlah =>
    aktivitas.length ? Math.round((jumlah / aktivitas.length) * 100) : 0
  );
  const mode = pilihModeRekap.value;
  const totalKemungkinan = mode === "harian"
    ? aktivitas.length
    : aktivitas.length * jumlahHari;
  const jumlahTerlaksana = mode === "harian"
    ? jumlahPerHari[tanggal - 1] || 0
    : jumlahPerHari.reduce((jumlah, selesai) => jumlah + selesai, 0);
  const jumlahTidakTerlaksana = Math.max(0, totalKemungkinan - jumlahTerlaksana);
  const persenTerlaksana = totalKemungkinan
    ? Math.round((jumlahTerlaksana / totalKemungkinan) * 100)
    : 0;
  const persenTidakTerlaksana = totalKemungkinan
    ? Math.round((jumlahTidakTerlaksana / totalKemungkinan) * 100)
    : 0;

  document.getElementById("labelPeriodeRekap").textContent = mode === "harian"
    ? `Harian • ${tanggal} ${namaBulan}`
    : `Bulanan • ${namaBulan}`;
  document.getElementById("persenTerlaksana").textContent = `${persenTerlaksana}%`;
  document.getElementById("jumlahTerlaksana").textContent = mode === "harian"
    ? `${jumlahTerlaksana} dari ${totalKemungkinan} kegiatan`
    : `${jumlahTerlaksana} dari ${totalKemungkinan} kesempatan`;
  document.getElementById("persenTidakTerlaksana").textContent = `${persenTidakTerlaksana}%`;
  document.getElementById("jumlahTidakTerlaksana").textContent = mode === "harian"
    ? `${jumlahTidakTerlaksana} dari ${totalKemungkinan} kegiatan`
    : `${jumlahTidakTerlaksana} dari ${totalKemungkinan} kesempatan`;

  const analisa = analisaBerdasarkanPersentase(persenTerlaksana);
  document.getElementById("kategoriAnalisa").textContent = analisa.kategori;
  document.getElementById("saranAnalisa").textContent = analisa.saran;

  let labels = [];
  let values = [];
  let datasetLabel = "";

  if (mode === "harian") {
    labels = URUTAN_JENIS;
    values = URUTAN_JENIS.map(jenis => {
      const items = aktivitas.filter(item => normalisasiJenis(item.jenis) === jenis);
      const selesai = items.filter(item => Number(item.hari?.[tanggal] || 0) === 1).length;
      return items.length ? Math.round((selesai / items.length) * 100) : 0;
    });
    datasetLabel = `Keberhasilan ${tanggal} ${namaBulan} (%)`;
  } else if (tipeGrafikRekap === "pie") {
    labels = URUTAN_JENIS;
    values = URUTAN_JENIS.map(jenis => {
      const items = aktivitas.filter(item => normalisasiJenis(item.jenis) === jenis);
      const selesai = items.reduce((jumlah, item) =>
        jumlah + item.hari.slice(1, jumlahHari + 1).reduce((jumlahHariSelesai, hari) =>
          jumlahHariSelesai + (Number(hari) === 1 ? 1 : 0), 0), 0);
      return items.length ? Math.round((selesai / (items.length * jumlahHari)) * 100) : 0;
    });
    datasetLabel = "Keberhasilan Jenis Bulanan (%)";
  } else if (tipeGrafikRekap === "line") {
    labels = persenPerTanggal.map((_, index) => String(index + 1));
    values = persenPerTanggal;
    datasetLabel = "Peningkatan Harian (%)";
  } else {
    labels = persenPerTanggal.map((_, index) => String(index + 1));
    values = persenPerTanggal;
    datasetLabel = "Keberhasilan per Tanggal (%)";
  }

  const ctx = document.getElementById("chartRekapBulanan").getContext("2d");
  const konfigurasiGrafik = {
    type: tipeGrafikRekap,
    data: {
      labels,
      datasets: [{
        label: datasetLabel,
        data: values,
        borderColor: "#c4b5fd",
        backgroundColor: tipeGrafikRekap === "line"
          ? "rgba(167, 139, 250, 0.2)"
          : ["#a78bfa", "#2dd4bf", "#fbbf24", "#38bdf8", "#fb7185"],
        fill: tipeGrafikRekap === "line",
        tension: 0.3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: "#f5f3ff" }
        }
      },
      scales: tipeGrafikRekap === "pie" ? {} : {
        x: {
          ticks: {
            color: "#ddd6fe",
            autoSkip: mode !== "bulanan",
            maxRotation: 0,
            minRotation: 0,
            font: { size: 9 }
          },
          grid: { color: "rgba(167, 139, 250, 0.15)" }
        },
        y: {
          beginAtZero: true,
          max: 100,
          ticks: { color: "#ddd6fe" },
          grid: { color: "rgba(167, 139, 250, 0.2)" }
        }
      }
    }
  };

  if (chartBulanan) {
    chartBulanan.config.type = konfigurasiGrafik.type;
    chartBulanan.data.labels = konfigurasiGrafik.data.labels;
    Object.assign(chartBulanan.data.datasets[0], konfigurasiGrafik.data.datasets[0]);
    chartBulanan.options.scales = konfigurasiGrafik.options.scales;
    chartBulanan.update("none");
  } else {
    chartBulanan = new Chart(ctx, konfigurasiGrafik);
  }
}

document.getElementById("formTambahPengingat").addEventListener("submit", event => {
  event.preventDefault();
  const text = inputPengingat.value.trim();
  if (!text) return;
  daftarPengingatEsok.push({ id: idCatatanBaru(), text });
  simpanDaftarPengingat();
  renderDaftarPengingat();
  inputPengingat.value = "";
  inputPengingat.focus();
});

document.getElementById("formTambahTarget").addEventListener("submit", event => {
  event.preventDefault();
  const input = document.getElementById("inputTarget");
  const text = input.value.trim();
  if (!text) return;
  daftarTargetHariIni.push({
    id: idCatatanBaru(),
    text,
    checked: false,
    source: "manual"
  });
  simpanDaftarTarget();
  renderDaftarTarget();
  input.value = "";
  input.focus();
});

document.getElementById("btnSalinPengingat").addEventListener("click", async () => {
  const isi = daftarPengingatEsok.map(item => item.text).join("\n");
  if (!isi) {
    statusSalin.textContent = "Belum ada pengingat untuk disalin.";
    return;
  }
  try {
    await navigator.clipboard.writeText(isi);
    statusSalin.textContent = "Daftar pengingat berhasil disalin.";
  } catch {
    const salinan = document.createElement("textarea");
    salinan.value = isi;
    document.body.appendChild(salinan);
    salinan.select();
    const berhasil = document.execCommand("copy");
    salinan.remove();
    statusSalin.textContent = berhasil
      ? "Daftar pengingat berhasil disalin."
      : "Gagal menyalin daftar pengingat.";
  }
});

// Toggle grafik rekapitulasi perbulan
document.querySelectorAll(".btn-mini").forEach(btn => {
  btn.addEventListener("click", () => {
    tipeGrafikRekap = btn.dataset.tipe;
    document.querySelectorAll(".btn-mini").forEach(b => b.classList.remove("aktif"));
    btn.classList.add("aktif");
    renderRekapitulasi();
  });
});

pilihBulan.addEventListener("change", () => {
  isiPilihanTanggal();
  renderChecklist3Kolom();
  renderRekapitulasi();
  muatCatatanTanggal();
});

pilihTanggal.addEventListener("change", () => {
  renderChecklist3Kolom();
  renderRekapitulasi();
  muatCatatanTanggal();
});
pilihModeRekap.addEventListener("change", renderRekapitulasi);
document.getElementById("tombolMuatUlang").addEventListener("click", () => muatData(true));