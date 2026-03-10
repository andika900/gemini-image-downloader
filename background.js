// Background Service Worker for Gemini Image Downloader

let isRunning = false;
let currentIndex = 0;
let totalImages = 0;
let tabId = null;
let downloadDelay = 5000;

// Load state from storage
async function loadState() {
  const saved = await chrome.storage.local.get(['isRunning', 'currentIndex', 'totalImages', 'tabId']);
  isRunning = saved.isRunning || false;
  currentIndex = saved.currentIndex || 0;
  totalImages = saved.totalImages || 0;
  tabId = saved.tabId || null;
  
  if (isRunning && tabId) {
    processNext();
  }
}

chrome.runtime.onStartup.addListener(loadState);
chrome.runtime.onInstalled.addListener(loadState);

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.action) {
    case 'start':
      tabId = request.tabId;
      totalImages = request.totalImages;
      downloadDelay = request.delay || 5000;
      currentIndex = 0;
      isRunning = true;
      chrome.storage.local.set({ isRunning: true, tabId, totalImages, currentIndex: 0, delay: downloadDelay });
      processNext();
      sendResponse({ success: true });
      break;
      
    case 'pause':
      isRunning = false;
      chrome.storage.local.set({ isRunning: false });
      sendResponse({ success: true });
      break;
      
    case 'reset':
      isRunning = false;
      currentIndex = 0;
      chrome.storage.local.set({ isRunning: false, currentIndex: 0 });
      sendResponse({ success: true });
      break;
      
    case 'getState':
      sendResponse({ isRunning, currentIndex, totalImages });
      break;
  }
  return true;
});

// Process downloads one by one
async function processNext() {
  const saved = await chrome.storage.local.get(['isRunning', 'currentIndex', 'totalImages', 'tabId', 'delay']);
  isRunning = saved.isRunning || false;
  currentIndex = saved.currentIndex || 0;
  totalImages = saved.totalImages || 0;
  tabId = saved.tabId;
  downloadDelay = saved.delay || 5000;
  
  if (!isRunning || currentIndex >= totalImages) {
    if (currentIndex >= totalImages && totalImages > 0) {
      isRunning = false;
      await chrome.storage.local.set({ isRunning: false });
    }
    return;
  }
  
  try {
    // Get image URL from content script
    const response = await chrome.tabs.sendMessage(tabId, {
      action: 'getImageUrl',
      index: currentIndex
    });
    
    if (response && response.url) {
      // Download directly using chrome.downloads API
      const filename = `gemini_image_${String(currentIndex + 1).padStart(3, '0')}.png`;
      
      await chrome.downloads.download({
        url: response.url,
        filename: filename,
        saveAs: false
      });
      
      console.log('Downloaded image', currentIndex, 'as', filename);
    } else {
      console.error('Failed to get image URL:', response?.error);
    }
    
    currentIndex++;
    await chrome.storage.local.set({ currentIndex });
    
    // Use configurable delay between downloads
    setTimeout(() => processNext(), downloadDelay);
    
  } catch (error) {
    console.error('Error in processNext:', error);
    currentIndex++;
    await chrome.storage.local.set({ currentIndex });
    setTimeout(() => processNext(), downloadDelay);
  }
}
