/**
 * SMKNH CBT SYSTEM - SMK Nurul Huda Baros
 * File: config.js
 * PENTING: Jangan menaruh Spreadsheet ID atau rahasia database di file ini!
 */
const APP_CONFIG = {
  APP_NAME: 'SMKNH CBT SYSTEM',
  SCHOOL_NAME: 'SMK Nurul Huda Baros',
  // Ganti dengan URL hasil Deploy -> New Deployment -> Web App di Google Apps Script Anda
  GAS_API_URL: 'https://script.google.com/macros/s/AKfycbyvvtefnix5wN5rEcf93gumpi5P0d5Onw5x4hDgALIz0BSty3JabZfk6iEEpXHaR8XziQ/exec',
  AUTOSAVE_DEBOUNCE_MS: 4000,   // Antre simpan 4 detik setelah siswa berhenti klik
  PROCTOR_POLL_INTERVAL_MS: 30000 // Polling proktor setiap 30 detik
};
