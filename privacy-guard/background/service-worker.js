// MV3 requires a service worker entry in manifest.json even when all logic runs in content scripts.
// This file exists to satisfy that requirement and provides hooks for future background features.

chrome.runtime.onInstalled.addListener(() => {
  console.log('Privacy Guard installed');
});

chrome.runtime.onMessage.addListener((message) => {
  console.log('Privacy Guard message:', message);
});
