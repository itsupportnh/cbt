/**
 * SMKNH CBT SYSTEM - SMK Nurul Huda Baros
 * File: app.js
 * Komunikasi: POST Content-Type text/plain;charset=utf-8 (menghindari CORS preflight GAS)
 */

const state = {
  token: localStorage.getItem('smknh_token') || '',
  user: JSON.parse(localStorage.getItem('smknh_user') || 'null'),
  exams: [],
  // Exam room state
  activeExam: null,
  questions: [],
  currentIndex: 0,
  answers: {},      // { soal_id: { jawaban, is_ragu } }
  dirtyQueue: {},   // antrean autosave hanya yang berubah
  autosaveTimer: null,
  countdownTimer: null,
  remainingSeconds: 0
};

async function apiCall(action, payload = {}, showLoader = true) {
  if (showLoader) setLoading(true);
  try {
    const res = await fetch(APP_CONFIG.GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify({
        action,
        session_token: state.token,
        payload
      })
    });
    const json = await res.json();
    if (json.status !== 'success') {
      throw new Error(json.message || 'Permintaan gagal.');
    }
    return json.data;
  } finally {
    if (showLoader) setLoading(false);
  }
}

function setLoading(show, text = 'Memproses...') {
  const el = document.getElementById('loadingOverlay');
  document.getElementById('loadingText').textContent = text;
  el.classList.toggle('d-none', !show);
  el.classList.toggle('d-flex', show);
}

function showView(viewId) {
  ['viewLogin', 'viewStaff', 'viewStudentHome', 'viewExamRoom'].forEach(id => {
    document.getElementById(id).classList.toggle('d-none', id !== viewId);
  });
}

// ---------- INISIALISASI ----------
document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  if (state.token && state.user) {
    routeByRole(state.user.role);
  } else {
    showView('viewLogin');
  }
});

function routeByRole(role) {
  if (role === 'SISWA') {
    showView('viewStudentHome');
    document.getElementById('studentIdentity').textContent = `${state.user.nama_lengkap} (${state.user.nis || ''})`;
    loadStudentExams();
  } else {
    showView('viewStaff');
    document.getElementById('staffRoleBadge').textContent = role;
    document.getElementById('staffWelcome').textContent = `Halo, ${state.user.nama_lengkap}`;
    loadStaffExams();
  }
}

// ---------- AUTH ----------
function bindEvents() {
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = document.getElementById('loginAlert');
    alertBox.classList.add('d-none');
    try {
      const data = await apiCall('login', {
        username: document.getElementById('loginUsername').value.trim(),
        password: document.getElementById('loginPassword').value
      });
      state.token = data.session_token;
      state.user = data.user;
      localStorage.setItem('smknh_token', state.token);
      localStorage.setItem('smknh_user', JSON.stringify(state.user));
      routeByRole(state.user.role);
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.classList.remove('d-none');
    }
  });

  document.getElementById('btnStaffLogout').addEventListener('click', logout);
  document.getElementById('btnStudentLogout').addEventListener('click', logout);
  document.getElementById('btnRefreshStaff').addEventListener('click', loadStaffExams);

  // Sidebar menu staff
  document.querySelectorAll('#staffMenu [data-tab]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('#staffMenu .nav-link').forEach(l => l.classList.remove('active'));
      link.classList.add('active');
      const target = link.dataset.tab;
      document.querySelectorAll('.staff-tab').forEach(t => t.classList.add('d-none'));
      document.getElementById(target).classList.remove('d-none');
    });
  });

  document.getElementById('btnLoadMonitor').addEventListener('click', loadProctorMonitor);
  document.getElementById('btnFinalizeAbsent').addEventListener('click', finalizeAbsent);
  document.getElementById('btnLoadRecap').addEventListener('click', loadRecap);
  document.getElementById('btnGradeAll').addEventListener('click', gradeAll);

  // Ruang ujian siswa
  document.getElementById('btnPrevQ').addEventListener('click', () => navigateQuestion(-1));
  document.getElementById('btnNextQ').addEventListener('click', () => navigateQuestion(1));
  document.getElementById('chkRagu').addEventListener('change', (e) => {
    const q = state.questions[state.currentIndex];
    if (!q) return;
    const prev = state.answers[q.soal_id] || { jawaban: null, is_ragu: false };
    recordAnswer(q.soal_id, prev.jawaban, e.target.checked);
  });
  document.getElementById('btnSubmitExam').addEventListener('click', confirmSubmitExam);

  // Deteksi perpindahan tab saat ujian berlangsung
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.activeExam) {
      apiCall('report_tab_switch', { exam_id: state.activeExam.exam_id }, false).catch(() => {});
    }
  });
}

async function logout() {
  try { await apiCall('logout', {}, false); } catch (_) {}
  localStorage.removeItem('smknh_token');
  localStorage.removeItem('smknh_user');
  state.token = '';
  state.user = null;
  state.activeExam = null;
  clearInterval(state.countdownTimer);
  showView('viewLogin');
}

// ---------- STAFF: EXAMS, MONITOR & RECAP ----------
async function loadStaffExams() {
  try {
    const list = await apiCall('list_exams');
    state.exams = list;
    const tbody = document.getElementById('examTableBody');
    const opts = list.map(e => `<option value="${e.exam_id}">${e.nama_ujian} (${e.exam_id})</option>`).join('');
    document.getElementById('monitorExamSelect').innerHTML = opts;
    document.getElementById('recapExamSelect').innerHTML = opts;

    tbody.innerHTML = list.map(e => `
      <tr>
        <td class="fw-semibold">${e.nama_ujian}</td>
        <td><span class="badge bg-secondary">${e.jenis_ujian}</span></td>
        <td>${e.durasi_menit} mnt</td>
        <td><code>${e.token_code || '-'}</code></td>
        <td>${e.token_active ? '<span class="badge bg-success">AKTIF</span>' : '<span class="badge bg-danger">NONAKTIF</span>'}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="toggleToken('${e.exam_id}', ${!e.token_active})">
            ${e.token_active ? 'Nonaktifkan' : 'Aktifkan'} Token
          </button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="6" class="text-center text-muted">Belum ada jadwal ujian.</td></tr>';
  } catch (err) {
    alert(err.message);
  }
}

async function toggleToken(examId, activate) {
  try {
    await apiCall('update_token', { exam_id: examId, is_active: activate });
    loadStaffExams();
  } catch (err) { alert(err.message); }
}

async function loadProctorMonitor() {
  const examId = document.getElementById('monitorExamSelect').value;
  if (!examId) return;
  try {
    const data = await apiCall('proctor_dashboard', { exam_id: examId });
    const s = data.stats;
    document.getElementById('monitorStatsRow').innerHTML = `
      <div class="col-6 col-md-2"><div class="card stat-card p-2"><small>Total</small><div class="fs-5 fw-bold">${s.total}</div></div></div>
      <div class="col-6 col-md-2"><div class="card stat-card p-2"><small>Belum Login</small><div class="fs-5 fw-bold">${s.belum_login}</div></div></div>
      <div class="col-6 col-md-2"><div class="card stat-card p-2"><small>Mengerjakan</small><div class="fs-5 fw-bold text-primary">${s.sedang_mengerjakan}</div></div></div>
      <div class="col-6 col-md-2"><div class="card stat-card p-2"><small>Terputus</small><div class="fs-5 fw-bold text-warning">${s.terputus}</div></div></div>
      <div class="col-6 col-md-2"><div class="card stat-card p-2"><small>Selesai</small><div class="fs-5 fw-bold text-success">${s.selesai}</div></div></div>
      <div class="col-6 col-md-2"><div class="card stat-card p-2"><small>Tidak Hadir</small><div class="fs-5 fw-bold text-danger">${s.tidak_hadir}</div></div></div>
    `;
    document.getElementById('monitorTableBody').innerHTML = data.participants.map(p => `
      <tr>
        <td><div class="fw-semibold">${p.nama_lengkap}</div><small class="text-muted">${p.nis}</small></td>
        <td>${p.kelas}</td>
        <td><span class="badge bg-info text-dark">${p.status_ujian}</span></td>
        <td><span class="badge bg-secondary">${p.status_penilaian}</span></td>
        <td>${p.tab_switch_count > 0 ? `<span class="badge bg-danger">${p.tab_switch_count}x</span>` : '0'}</td>
        <td>
          ${p.status_ujian !== 'SELESAI' ? `<button class="btn btn-sm btn-outline-warning" onclick="resetSession('${examId}','${p.student_id}')">Reset</button>` : '-'}
        </td>
      </tr>
    `).join('');
  } catch (err) { alert(err.message); }
}

async function resetSession(examId, studentId) {
  if (!confirm('Reset sesi siswa ini? Jawaban tersimpan tetap aman.')) return;
  try {
    await apiCall('reset_session', { exam_id: examId, student_id: studentId });
    loadProctorMonitor();
  } catch (err) { alert(err.message); }
}

async function finalizeAbsent() {
  const examId = document.getElementById('monitorExamSelect').value;
  if (!examId || !confirm('Ubah seluruh peserta BELUM LOGIN menjadi TIDAK HADIR?')) return;
  try {
    const res = await apiCall('finalize_absent', { exam_id: examId });
    alert(`Berhasil memfinalisasi ${res.finalized_absent} peserta sebagai TIDAK HADIR.`);
    loadProctorMonitor();
  } catch (err) { alert(err.message); }
}

async function loadRecap() {
  const examId = document.getElementById('recapExamSelect').value;
  if (!examId) return;
  try {
    const [recap, analysis] = await Promise.all([
      apiCall('exam_recap', { exam_id: examId }),
      apiCall('exam_analysis', { exam_id: examId })
    ]);
    document.getElementById('analysisCards').innerHTML = `
      <div class="col-6 col-md-3"><div class="card stat-card p-2"><small>Rata-rata</small><div class="fs-5 fw-bold">${analysis.nilai_rata_rata}</div></div></div>
      <div class="col-6 col-md-3"><div class="card stat-card p-2"><small>Tertinggi / Terendah</small><div class="fs-5 fw-bold">${analysis.nilai_tertinggi} / ${analysis.nilai_terendah}</div></div></div>
      <div class="col-6 col-md-3"><div class="card stat-card p-2"><small>Tuntas (KKM ${analysis.kkm})</small><div class="fs-5 fw-bold text-success">${analysis.tuntas}</div></div></div>
      <div class="col-6 col-md-3"><div class="card stat-card p-2"><small>Hadir / Tidak Hadir</small><div class="fs-5 fw-bold">${analysis.hadir} / ${analysis.tidak_hadir}</div></div></div>
    `;
    document.getElementById('recapTableBody').innerHTML = recap.map(r => `
      <tr>
        <td>${r.nis}</td>
        <td>${r.nama_lengkap}</td>
        <td>${r.kelas}</td>
        <td>${r.status_ujian}</td>
        <td>${r.status_penilaian}</td>
        <td>${r.nilai_objektif}</td>
        <td>${r.nilai_esai}</td>
        <td class="fw-bold">${r.nilai_akhir}</td>
      </tr>
    `).join('');
  } catch (err) { alert(err.message); }
}

async function gradeAll() {
  const examId = document.getElementById('recapExamSelect').value;
  if (!examId) return;
  try {
    await apiCall('grade_all', { exam_id: examId });
    loadRecap();
  } catch (err) { alert(err.message); }
}

// ---------- SISWA: DAFTAR & RUANG UJIAN ----------
async function loadStudentExams() {
  try {
    const list = await apiCall('student_exams');
    document.getElementById('studentExamList').innerHTML = list.map(e => `
      <div class="col-md-6">
        <div class="card shadow-sm border-0 h-100">
          <div class="card-body">
            <h6 class="fw-bold text-navy">${e.nama_ujian}</h6>
            <div class="small text-muted mb-2">Durasi: ${e.durasi_menit} menit | Soal: ${e.jumlah_soal}</div>
            <div class="mb-3"><span class="badge bg-info text-dark">${e.status_ujian}</span></div>
            ${e.status_ujian === 'SELESAI'
              ? '<span class="text-success small fw-semibold">Sudah dikumpulkan</span>'
              : `<div class="input-group input-group-sm">
                   <input type="text" class="form-control text-uppercase" id="tkn_${e.exam_id}" placeholder="Masukkan Token">
                   <button class="btn btn-navy" onclick="enterExam('${e.exam_id}')">Mulai</button>
                 </div>`
            }
          </div>
        </div>
      </div>
    `).join('') || '<div class="col-12 text-muted">Belum ada jadwal ujian untuk Anda.</div>';
  } catch (err) { alert(err.message); }
}

async function enterExam(examId) {
  const tokenInput = document.getElementById(`tkn_${examId}`);
  const tokenCode = tokenInput ? tokenInput.value.trim() : '';
  try {
    const data = await apiCall('start_exam', {
      exam_id: examId,
      token_code: tokenCode,
      device_info: navigator.userAgent.substring(0, 100)
    });
    state.activeExam = data.exam;
    state.questions = data.questions;
    state.answers = data.saved_answers || {};
    state.remainingSeconds = data.remaining_seconds;
    state.currentIndex = 0;

    document.getElementById('roomExamTitle').textContent = data.exam.nama_ujian;
    document.getElementById('roomStudentName').textContent = state.user.nama_lengkap;
    showView('viewExamRoom');
    renderQuestion();
    startTimer();
  } catch (err) { alert(err.message); }
}

function renderQuestion() {
  const q = state.questions[state.currentIndex];
  if (!q) return;
  document.getElementById('questionNumberLabel').textContent = `Soal No. ${state.currentIndex + 1} dari ${state.questions.length}`;
  document.getElementById('questionContent').innerHTML = q.pertanyaan_html;

  const saved = state.answers[q.soal_id] || { jawaban: null, is_ragu: false };
  document.getElementById('chkRagu').checked = Boolean(saved.is_ragu);

  const container = document.getElementById('optionsContainer');
  if (q.tipe_soal === 'PG' || q.tipe_soal === 'BENAR_SALAH') {
    container.innerHTML = q.opsi.map(o => `
      <div class="form-check border rounded p-2 mb-2">
        <input class="form-check-input ms-1" type="radio" name="opt_${q.soal_id}" value="${o.opsi_id}"
          ${saved.jawaban === o.opsi_id ? 'checked' : ''}
          onchange="recordAnswer('${q.soal_id}', '${o.opsi_id}', document.getElementById('chkRagu').checked)">
        <label class="form-check-label ms-2">${o.teks_opsi_html}</label>
      </div>
    `).join('');
  } else if (q.tipe_soal === 'ISIAN' || q.tipe_soal === 'ESAI') {
    container.innerHTML = `<textarea class="form-control" rows="${q.tipe_soal === 'ESAI' ? 5 : 2}"
      oninput="recordAnswer('${q.soal_id}', this.value, document.getElementById('chkRagu').checked)">${saved.jawaban || ''}</textarea>`;
  } else {
    container.innerHTML = '<div class="text-muted small">Tipe soal kompleks siap dirender sesuai konfigurasi opsi.</div>';
  }

  document.getElementById('btnPrevQ').disabled = state.currentIndex === 0;
  const isLast = state.currentIndex === state.questions.length - 1;
  document.getElementById('btnNextQ').classList.toggle('d-none', isLast);
  document.getElementById('btnSubmitExam').classList.toggle('d-none', !isLast);
  renderNavGrid();
}

function renderNavGrid() {
  document.getElementById('questionNavGrid').innerHTML = state.questions.map((q, idx) => {
    const a = state.answers[q.soal_id];
    let cls = 'btn btn-outline-secondary q-nav-btn';
    if (a && a.is_ragu) cls += ' ragu';
    else if (a && a.jawaban !== null && a.jawaban !== '') cls += ' answered';
    if (idx === state.currentIndex) cls += ' current';
    return `<button class="${cls}" onclick="jumpToQuestion(${idx})">${idx + 1}</button>`;
  }).join('');
}

function navigateQuestion(delta) {
  const next = state.currentIndex + delta;
  if (next >= 0 && next < state.questions.length) {
    state.currentIndex = next;
    renderQuestion();
  }
}

function jumpToQuestion(idx) {
  state.currentIndex = idx;
  renderQuestion();
}

function recordAnswer(soalId, jawaban, isRagu) {
  state.answers[soalId] = { jawaban, is_ragu: isRagu };
  state.dirtyQueue[soalId] = { soal_id: soalId, jawaban, is_ragu: isRagu };
  localStorage.setItem(`smknh_draft_${state.activeExam.exam_id}`, JSON.stringify(state.answers));

  document.getElementById('saveIndicator').textContent = 'Menyimpan...';
  clearTimeout(state.autosaveTimer);
  state.autosaveTimer = setTimeout(flushAutosave, APP_CONFIG.AUTOSAVE_DEBOUNCE_MS);
  renderNavGrid();
}

async function flushAutosave() {
  const batch = Object.values(state.dirtyQueue);
  if (batch.length === 0) return;
  state.dirtyQueue = {};
  try {
    await apiCall('autosave_answers', { exam_id: state.activeExam.exam_id, answers: batch }, false);
    document.getElementById('saveIndicator').textContent = 'Tersimpan';
  } catch (_) {
    // Kembalikan ke antrean jika koneksi putus
    batch.forEach(item => { state.dirtyQueue[item.soal_id] = item; });
    document.getElementById('saveIndicator').textContent = 'Offline (Lokal)';
  }
}

function startTimer() {
  clearInterval(state.countdownTimer);
  const el = document.getElementById('examTimer');
  state.countdownTimer = setInterval(() => {
    if (state.remainingSeconds <= 0) {
      clearInterval(state.countdownTimer);
      submitExamFinal();
      return;
    }
    state.remainingSeconds--;
    const h = String(Math.floor(state.remainingSeconds / 3600)).padStart(2, '0');
    const m = String(Math.floor((state.remainingSeconds % 3600) / 60)).padStart(2, '0');
    const s = String(state.remainingSeconds % 60).padStart(2, '0');
    el.textContent = `${h}:${m}:${s}`;
  }, 1000);
}

function confirmSubmitExam() {
  if (confirm('Apakah Anda yakin ingin mengakhiri ujian dan mengumpulkan semua jawaban?')) {
    submitExamFinal();
  }
}

async function submitExamFinal() {
  try {
    await apiCall('submit_exam', {
      exam_id: state.activeExam.exam_id,
      final_answers: Object.values(state.dirtyQueue)
    });
    clearInterval(state.countdownTimer);
    localStorage.removeItem(`smknh_draft_${state.activeExam.exam_id}`);
    state.activeExam = null;
    alert('Ujian berhasil dikumpulkan. Terima kasih!');
    showView('viewStudentHome');
    loadStudentExams();
  } catch (err) { alert(err.message); }
}
