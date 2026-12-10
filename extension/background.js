let currentTranscript = '';
let activeMeta = { topic: '', subject: '', sourceUrl: '' };

function isPwUrl(url = '') {
  return /^https:\/\/([a-z0-9-]+\.)?pw\.live\//i.test(url);
}

// Auto-detect https://www.pw.live/ tabs and highlight extension badge + notify
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url) return;
  if (isPwUrl(tab.url)) {
    chrome.action.setBadgeText({ tabId, text: 'PW' });
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#16a34a' });
    chrome.storage.local.set({ lastPwTopic: (tab.title || 'PW Lecture').replace(/\s*[-|]\s*Physics Wallah.*$/i, '').trim() });
    chrome.notifications.create(`pw-detect-${tabId}`, {
      type: 'basic',
      iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      title: 'PW Lecture Detected',
      message: 'Click the Tracker Lecture Transcriber icon to auto-start Gemini 3.5 Transcribe Live (works with headphones).',
    });
  } else {
    chrome.action.setBadgeText({ tabId, text: '' });
  }
});

async function ensureOffscreen() {
  const existing = await chrome.offscreen.hasDocument();
  if (!existing) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA'],
      justification: 'Capture live lecture tab audio for Gemini transcription',
    });
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'POPUP_START') {
    (async () => {
      currentTranscript = '';
      activeMeta = {
        topic: msg.topic || 'General Lecture',
        subject: msg.subject || 'GATE',
        sourceUrl: msg.sourceUrl || '',
      };
      await ensureOffscreen();
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: msg.tabId });
      const res = await chrome.runtime.sendMessage({
        type: 'START_CAPTURE',
        streamId,
        geminiKey: msg.geminiKey,
        groqKey: msg.groqKey,
        topic: activeMeta.topic,
        subject: activeMeta.subject,
      });
      await chrome.storage.local.set({ isRecording: true, liveTranscript: '', activeMeta });
      sendResponse(res);
    })().catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  if (msg?.type === 'POPUP_STOP') {
    (async () => {
      await chrome.runtime.sendMessage({ type: 'STOP_CAPTURE' }).catch(() => {});
      await chrome.storage.local.set({ isRecording: false });
      sendResponse({ ok: true, transcript: currentTranscript, meta: activeMeta });
    })();
    return true;
  }

  if (msg?.type === 'TRANSCRIPT_CHUNK' && msg.text) {
    currentTranscript = `${currentTranscript}\n${msg.text}`.trim();
    chrome.storage.local.set({
      liveTranscript: currentTranscript,
      liveStatus: msg.status || 'Transcribed chunk',
    });
  }

  if (msg?.type === 'TRANSCRIBE_STATUS' && msg.status) {
    chrome.storage.local.set({ liveStatus: msg.status });
  }
});
