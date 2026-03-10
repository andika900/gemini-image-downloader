// Content script for Gemini Image Downloader
console.log('Gemini Image Downloader: Content script loaded');

const SELECTORS = {
  image: 'img.image.animate.loaded',
  downloadButton: 'mat-icon[fonticon="download"]',
  loadingSpinner: 'mat-spinner[data-test-id="download-spinner"]',
  downloadingSnackbar: '.mat-mdc-snack-bar-label, .mdc-snackbar__label',
  successSnackbar: '.mat-mdc-snack-bar-label, .mdc-snackbar__label'
};

let downloadedIndices = new Set();
let failedIndices = [];
let scrollInterval = null;

// Find all images on page
function getAllImages() {
  return Array.from(document.querySelectorAll(SELECTORS.image));
}

// Scroll image into view
function scrollToImage(img) {
  img.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Trigger hover on image to show buttons
function hoverImage(img) {
  const mouseEnter = new MouseEvent('mouseenter', {
    bubbles: true,
    cancelable: true,
    view: window
  });
  const mouseOver = new MouseEvent('mouseover', {
    bubbles: true,
    cancelable: true,
    view: window
  });
  
  img.dispatchEvent(mouseEnter);
  img.dispatchEvent(mouseOver);
  
  // Also try on parent elements
  let parent = img.parentElement;
  for (let i = 0; i < 5 && parent; i++) {
    parent.dispatchEvent(mouseEnter);
    parent.dispatchEvent(mouseOver);
    parent = parent.parentElement;
  }
}

// Find download button near image
function findDownloadButton(img) {
  // Search in parent containers
  let container = img.parentElement;
  for (let i = 0; i < 10 && container; i++) {
    const btn = container.querySelector(SELECTORS.downloadButton);
    if (btn) return btn;
    container = container.parentElement;
  }
  
  // Fallback: find any visible download button
  const allBtns = document.querySelectorAll(SELECTORS.downloadButton);
  for (const btn of allBtns) {
    if (isVisible(btn)) return btn;
  }
  
  return null;
}

// Check if element is visible
function isVisible(el) {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  return style.display !== 'none' && 
         style.visibility !== 'hidden' && 
         rect.width > 0 && 
         rect.height > 0;
}

// Check if download is in progress (spinner visible OR snackbar showing)
function isDownloading() {
  // Check spinner
  const spinner = document.querySelector(SELECTORS.loadingSpinner);
  if (spinner && isVisible(spinner)) return true;
  
  // Check snackbar with download text
  const snackbars = document.querySelectorAll(SELECTORS.downloadingSnackbar);
  for (const snackbar of snackbars) {
    const text = snackbar.textContent || '';
    if (text.includes('download') || text.includes('Download') || text.includes('Mendownload')) {
      if (isVisible(snackbar)) return true;
    }
  }
  
  return false;
}

// Check if download completed successfully
function isDownloadSuccess() {
  const snackbars = document.querySelectorAll(SELECTORS.successSnackbar);
  for (const snackbar of snackbars) {
    const text = snackbar.textContent || '';
    if (text.includes('didownload') || text.includes('downloaded') || text.includes('Gambar didownload')) {
      if (isVisible(snackbar)) return true;
    }
  }
  return false;
}

// Wait for download to complete
function waitForDownloadComplete() {
  return new Promise((resolve) => {
    let checks = 0;
    const maxChecks = 120; // 60 seconds max
    let downloadingSeenCount = 0;
    let successSeenAt = 0;
    
    const interval = setInterval(() => {
      checks++;
      
      const downloading = isDownloading();
      const success = isDownloadSuccess();
      
      if (downloading) {
        downloadingSeenCount++;
        successSeenAt = 0; // Reset success counter while downloading
      }
      
      // Success: snackbar shows "Gambar didownload" AFTER we saw downloading
      if (success && downloadingSeenCount > 0) {
        successSeenAt++;
        // Wait a bit to make sure it's stable
        if (successSeenAt >= 2) {
          clearInterval(interval);
          console.log('Download success detected!');
          // Wait for snackbar to disappear before next download
          setTimeout(() => resolve('success'), 2000);
          return;
        }
      }
      
      // Done: was downloading, now stopped (but no success message)
      if (!downloading && !success && downloadingSeenCount > 3) {
        clearInterval(interval);
        setTimeout(() => resolve('done'), 1500);
        return;
      }
      
      // Fallback: no download indicator seen after 10 seconds
      if (!downloading && downloadingSeenCount === 0 && checks >= 20) {
        clearInterval(interval);
        resolve('no_download');
        return;
      }
      
      if (checks >= maxChecks) {
        clearInterval(interval);
        resolve('timeout');
      }
    }, 500);
  });
}

// Execute click in page context using Function constructor
function clickButtonAtIndex(index) {
  const btns = document.querySelectorAll(SELECTORS.downloadButton);
  const btn = btns[index];
  
  if (!btn) {
    console.log('Button not found at index', index);
    return false;
  }
  
  // Scroll button into view
  btn.scrollIntoView({ block: 'center' });
  
  // Get fresh rect after scroll
  setTimeout(() => {
    const rect = btn.getBoundingClientRect();
    console.log(`Button ${index} rect after scroll:`, rect.top, rect.left);
    
    // Create and dispatch mouse events sequence (like real click)
    const events = ['mousedown', 'mouseup', 'click'];
    events.forEach(eventType => {
      const evt = new MouseEvent(eventType, {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 0,
        buttons: eventType === 'mousedown' ? 1 : 0,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        screenX: rect.left + rect.width / 2,
        screenY: rect.top + rect.height / 2
      });
      btn.dispatchEvent(evt);
    });
    
    // Also try clicking parent button
    const parentBtn = btn.closest('button');
    if (parentBtn) {
      const parentRect = parentBtn.getBoundingClientRect();
      events.forEach(eventType => {
        const evt = new MouseEvent(eventType, {
          bubbles: true,
          cancelable: true,
          view: window,
          button: 0,
          buttons: eventType === 'mousedown' ? 1 : 0,
          clientX: parentRect.left + parentRect.width / 2,
          clientY: parentRect.top + parentRect.height / 2
        });
        parentBtn.dispatchEvent(evt);
      });
    }
  }, 300);
  
  return true;
}

// Download single image by index with retry
async function downloadImageByIndex(index, retryCount = 0) {
  const maxRetries = 2;
  const images = getAllImages();
  
  if (index >= images.length) {
    return { success: false, error: 'Index out of range', total: images.length };
  }
  
  const img = images[index];
  
  // Scroll to image first
  scrollToImage(img);
  await sleep(800);
  
  // Hover to show buttons
  hoverImage(img);
  await sleep(600);
  
  // Verify button exists
  const allButtons = document.querySelectorAll(SELECTORS.downloadButton);
  if (!allButtons[index]) {
    if (retryCount < maxRetries) {
      console.log(`Retry ${retryCount + 1}: Download button not found, retrying...`);
      await sleep(1000);
      return downloadImageByIndex(index, retryCount + 1);
    }
    failedIndices.push(index + 1);
    return { success: false, error: 'Download button not found' };
  }
  
  // Click button
  clickButtonAtIndex(index);
  console.log('Clicked download button for image', index);
  
  // Wait for download to complete
  await sleep(500);
  const result = await waitForDownloadComplete();
  
  console.log('Download result:', result);
  
  if (result === 'success' || result === 'done') {
    downloadedIndices.add(index);
    return { success: true, index, total: images.length };
  }
  
  if (result === 'no_download' || result === 'timeout') {
    if (retryCount < maxRetries) {
      console.log(`Retry ${retryCount + 1}: Download may have failed (${result}), retrying...`);
      await sleep(2000);
      return downloadImageByIndex(index, retryCount + 1);
    }
    // Mark as failed after all retries
    failedIndices.push(index + 1); // +1 for human readable (1-based)
    console.log(`Image ${index + 1} FAILED after ${maxRetries} retries`);
    return { success: false, error: result, failedIndex: index + 1 };
  }
  
  downloadedIndices.add(index);
  return { success: true, index, total: images.length };
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Prepare for download - scroll and hover only
async function prepareForDownload(index) {
  const images = getAllImages();
  if (index >= images.length) return;
  
  const img = images[index];
  
  // Scroll to image
  scrollToImage(img);
  await sleep(800);
  
  // Hover to show buttons
  hoverImage(img);
  await sleep(600);
}

// Listen for messages from popup/background
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Gemini Image Downloader: Received message', request.action);
  
  switch (request.action) {
    case 'ping':
      sendResponse({ alive: true });
      break;
      
    case 'getImageCount':
      const images = getAllImages();
      sendResponse({ count: images.length });
      break;
      
    case 'downloadImage':
      downloadImageByIndex(request.index)
        .then(result => sendResponse(result))
        .catch(err => sendResponse({ success: false, error: err.message }));
      return true; // Keep channel open for async
      
    case 'prepareDownload':
      // Just scroll and hover, click will be done from background
      prepareForDownload(request.index)
        .then(() => sendResponse({ success: true }))
        .catch(err => sendResponse({ success: false, error: err.message }));
      return true;
      
    case 'getImageUrl':
      const imgs = getAllImages();
      if (request.index < imgs.length) {
        const imgUrl = imgs[request.index].src;
        sendResponse({ url: imgUrl });
      } else {
        sendResponse({ error: 'Index out of range' });
      }
      break;
      
    case 'isDownloading':
      sendResponse({ downloading: isDownloading() });
      break;
      
    case 'reset':
      downloadedIndices.clear();
      failedIndices = [];
      sendResponse({ success: true });
      break;
      
    case 'getReport':
      sendResponse({
        success: downloadedIndices.size,
        failed: failedIndices.length,
        failedList: [...failedIndices]
      });
      break;
      
    case 'startScrollTop':
      startScrollToTop();
      sendResponse({ success: true });
      break;
      
    case 'stopScrollTop':
      stopScrollToTop();
      sendResponse({ success: true });
      break;
  }
});

// Auto scroll to top - scroll to first image repeatedly until user stops
function startScrollToTop() {
  scrollInterval = setInterval(() => {
    const firstImage = document.querySelector(SELECTORS.image);
    
    if (firstImage) {
      firstImage.scrollIntoView({ block: 'start' });
    } else {
      // No images, try scroll up anyway
      window.scrollBy(0, -500);
    }
  }, 300);
}

function stopScrollToTop() {
  if (scrollInterval) {
    clearInterval(scrollInterval);
    scrollInterval = null;
  }
}

console.log('Gemini Image Downloader: Ready');
