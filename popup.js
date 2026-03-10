// DOM Elements
const totalInput = document.getElementById('totalInput');
const delayInput = document.getElementById('delayInput');
const scanBtn = document.getElementById('scanBtn');
const scrollTopBtn = document.getElementById('scrollTopBtn');
const stopScrollBtn = document.getElementById('stopScrollBtn');
const progressSection = document.getElementById('progressSection');
const progressText = document.getElementById('progressText');
const progressFill = document.getElementById('progressFill');
const statusText = document.getElementById('statusText');
const reportSection = document.getElementById('reportSection');
const reportSuccess = document.getElementById('reportSuccess');
const reportFailed = document.getElementById('reportFailed');
const reportFailedList = document.getElementById('reportFailedList');
const startBtn = document.getElementById('startBtn');
const pauseBtn = document.getElementById('pauseBtn');
const resetBtn = document.getElementById('resetBtn');
const status = document.getElementById('status');

let tabId = null;
let isRunning = false;
let isScrolling = false;
let currentIndex = 0;
let totalImages = 0;

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  // Check if on Gemini
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url && tab.url.includes('gemini.google.com')) {
    tabId = tab.id;
    updateStatus('Ready', '');
  } else {
    updateStatus('Open gemini.google.com', 'error');
    startBtn.disabled = true;
    scanBtn.disabled = true;
  }
  
  // Load saved state
  await loadState();
  
  // Poll for updates
  setInterval(loadState, 1000);
});

// Scroll to top button
scrollTopBtn.addEventListener('click', async () => {
  if (!tabId) return;
  
  try {
    await chrome.tabs.sendMessage(tabId, { action: 'startScrollTop' });
    isScrolling = true;
    scrollTopBtn.classList.add('hidden');
    stopScrollBtn.classList.remove('hidden');
    statusText.textContent = 'Scrolling ke atas...';
  } catch (e) {
    statusText.textContent = 'Refresh halaman Gemini (F5)';
  }
});

// Stop scroll button
stopScrollBtn.addEventListener('click', async () => {
  if (!tabId) return;
  
  try {
    await chrome.tabs.sendMessage(tabId, { action: 'stopScrollTop' });
  } catch (e) {}
  
  isScrolling = false;
  stopScrollBtn.classList.add('hidden');
  scrollTopBtn.classList.remove('hidden');
  statusText.textContent = 'Scroll dihentikan';
});

// Listen for scroll complete message
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'scrollComplete') {
    isScrolling = false;
    stopScrollBtn.classList.add('hidden');
    scrollTopBtn.classList.remove('hidden');
    statusText.textContent = 'Sudah di paling atas!';
  }
});

async function loadState() {
  const saved = await chrome.storage.local.get(['isRunning', 'currentIndex', 'totalImages', 'delay']);
  
  const wasRunning = isRunning;
  isRunning = saved.isRunning || false;
  currentIndex = saved.currentIndex || 0;
  totalImages = saved.totalImages || parseInt(totalInput.value) || 0;
  
  if (totalImages > 0) {
    totalInput.value = totalImages;
  }
  
  if (saved.delay) {
    delayInput.value = saved.delay;
  }
  
  updateProgress();
  
  if (isRunning && !wasRunning) {
    startBtn.classList.add('hidden');
    pauseBtn.classList.remove('hidden');
    updateStatus('Downloading...', 'processing');
  } else if (!isRunning && wasRunning) {
    pauseBtn.classList.add('hidden');
    startBtn.classList.remove('hidden');
    
    if (currentIndex >= totalImages && totalImages > 0) {
      updateStatus('✓ Selesai!', 'success');
      statusText.textContent = '🎉 Semua gambar sudah diproses!';
      // Show report
      showReport();
    } else {
      updateStatus('Paused', '');
    }
  }
}

function updateProgress() {
  const total = totalImages || parseInt(totalInput.value) || 0;
  const progress = total > 0 ? (currentIndex / total) * 100 : 0;
  
  progressText.textContent = `${currentIndex}/${total}`;
  progressFill.style.width = `${progress}%`;
  
  if (currentIndex >= total && total > 0) {
    progressText.classList.add('done');
    progressFill.classList.add('done');
  } else {
    progressText.classList.remove('done');
    progressFill.classList.remove('done');
  }
  
  if (isRunning) {
    statusText.textContent = `Downloading gambar ${currentIndex + 1}...`;
  }
}

// Scan button - get actual image count from page
scanBtn.addEventListener('click', async () => {
  if (!tabId) return;
  
  try {
    const response = await chrome.tabs.sendMessage(tabId, { action: 'getImageCount' });
    if (response && response.count !== undefined) {
      totalInput.value = response.count;
      totalImages = response.count;
      await chrome.storage.local.set({ totalImages: response.count });
      statusText.textContent = `Ditemukan ${response.count} gambar`;
    }
  } catch (e) {
    statusText.textContent = 'Refresh halaman Gemini (F5)';
  }
});

// Start button
startBtn.addEventListener('click', async () => {
  if (!tabId) {
    alert('Buka gemini.google.com dulu');
    return;
  }
  
  // Test connection
  try {
    await chrome.tabs.sendMessage(tabId, { action: 'ping' });
  } catch (e) {
    alert('Refresh halaman Gemini (F5)');
    return;
  }
  
  totalImages = parseInt(totalInput.value) || 0;
  if (totalImages <= 0) {
    alert('Masukkan jumlah gambar');
    return;
  }
  
  const delay = parseInt(delayInput.value) || 5000;
  
  // Save and start
  await chrome.storage.local.set({ totalImages, tabId, delay });
  chrome.runtime.sendMessage({ action: 'start', tabId, totalImages, delay });
  
  isRunning = true;
  startBtn.classList.add('hidden');
  pauseBtn.classList.remove('hidden');
  updateStatus('Downloading...', 'processing');
});

// Pause button
pauseBtn.addEventListener('click', async () => {
  chrome.runtime.sendMessage({ action: 'pause' });
  isRunning = false;
  await chrome.storage.local.set({ isRunning: false });
  
  pauseBtn.classList.add('hidden');
  startBtn.classList.remove('hidden');
  startBtn.textContent = '▶ Resume';
  updateStatus('Paused', '');
});

// Reset button
resetBtn.addEventListener('click', async () => {
  chrome.runtime.sendMessage({ action: 'reset' });
  
  if (tabId) {
    try {
      await chrome.tabs.sendMessage(tabId, { action: 'reset' });
    } catch (e) {}
  }
  
  isRunning = false;
  currentIndex = 0;
  await chrome.storage.local.set({ isRunning: false, currentIndex: 0 });
  
  pauseBtn.classList.add('hidden');
  startBtn.classList.remove('hidden');
  startBtn.textContent = '▶ Start';
  
  updateProgress();
  updateStatus('Reset', '');
  statusText.textContent = 'Ready';
});

function updateStatus(message, type) {
  status.className = `status ${type}`;
  status.querySelector('span').textContent = message;
}

async function showReport() {
  if (!tabId) return;
  
  try {
    const report = await chrome.tabs.sendMessage(tabId, { action: 'getReport' });
    
    reportSection.classList.remove('hidden');
    reportSuccess.textContent = report.success;
    reportFailed.textContent = report.failed;
    
    if (report.failedList && report.failedList.length > 0) {
      reportFailedList.textContent = `No: ${report.failedList.join(', ')}`;
      reportFailedList.classList.remove('hidden');
    } else {
      reportFailedList.classList.add('hidden');
    }
  } catch (e) {
    console.error('Failed to get report:', e);
  }
}
