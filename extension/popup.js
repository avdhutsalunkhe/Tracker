const ids = ['topic', 'subject', 'geminiKey', 'groqKey', 'sbUrl', 'sbAnon', 'userId'];
const els = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const saveBtn = document.getElementById('saveBtn');
const statusEl = document.getElementById('status');
const transcriptBox = document.getElementById('transcriptBox');

function setStatus(msg, isErr = false) {
  statusEl.style.color = isErr ? '#f87171' : '#34d399';
  statusEl.textContent = msg;
}

// Load saved settings & live transcript; auto-start if opened on https://www.pw.live/
chrome.storage.local.get([...ids, 'isRecording', 'liveTranscript', 'lastPwTopic'], async (data) => {
  for (const id of ids) {
    if (data[id]) els[id].value = data[id];
  }
  if (data.liveTranscript) transcriptBox.value = data.liveTranscript;
  if (data.isRecording) {
    startBtn.style.display = 'none';
    stopBtn.style.display = 'block';
    setStatus('Recording tab audio (headphones supported)...');
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url && /^https:\/\/([a-z0-9-]+\.)?pw\.live\//i.test(tab.url)) {
    if (!els.topic.value.trim()) {
      els.topic.value = (data.lastPwTopic || tab.title || 'PW Lecture').trim();
    }
    if (els.geminiKey.value.trim() || els.groqKey.value.trim()) {
      setStatus('pw.live detected — auto-starting Gemini 3.5 Transcribe Live...');
      startBtn.click();
    } else {
      setStatus('pw.live detected! Enter your Gemini key above and click Start.');
    }
  }
});

// Save inputs on change
for (const id of ids) {
  els[id].addEventListener('change', () => {
    chrome.storage.local.set({ [id]: els[id].value.trim() });
  });
}

// Poll live transcript updates while popup is open
chrome.storage.onChanged.addListener((changes) => {
  if (changes.liveTranscript) {
    transcriptBox.value = changes.liveTranscript.newValue || '';
  }
});

startBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return setStatus('No active tab found.', true);

  const cfg = Object.fromEntries(ids.map((id) => [id, els[id].value.trim()]));
  await chrome.storage.local.set(cfg);

  chrome.runtime.sendMessage(
    {
      type: 'POPUP_START',
      tabId: tab.id,
      sourceUrl: tab.url || '',
      ...cfg,
    },
    (res) => {
      if (!res?.ok) {
        setStatus(res?.error || 'Failed to start capture.', true);
        return;
      }
      startBtn.style.display = 'none';
      stopBtn.style.display = 'block';
      setStatus('Capturing & transcribing with Gemini...');
    }
  );
});

stopBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'POPUP_STOP' }, (res) => {
    startBtn.style.display = 'block';
    stopBtn.style.display = 'none';
    if (res?.transcript) transcriptBox.value = res.transcript;
    setStatus('Capture stopped. Click Save to store in Supabase.');
  });
});

saveBtn.addEventListener('click', async () => {
  const sbUrl = els.sbUrl.value.trim().replace(/\/$/, '');
  const sbAnon = els.sbAnon.value.trim();
  const userId = els.userId.value.trim();
  const transcript = transcriptBox.value.trim();

  if (!sbUrl || !sbAnon || !userId || !transcript) {
    setStatus('Fill Supabase URL, Anon Key, User ID & transcript.', true);
    return;
  }

  setStatus('Saving to Supabase...');
  try {
    // 1. Fetch existing lecture_transcripts from user_cloud_state
    const getResp = await fetch(
      `${sbUrl}/rest/v1/user_cloud_state?user_id=eq.${encodeURIComponent(userId)}&state_key=eq.lecture_transcripts&select=payload`,
      { headers: { apikey: sbAnon, Authorization: `Bearer ${sbAnon}` } }
    );
    const existingRows = getResp.ok ? await getResp.json() : [];
    const prevList = Array.isArray(existingRows?.[0]?.payload) ? existingRows[0].payload : [];

    const newItem = {
      id: `tr-${Date.now()}`,
      topic: els.topic.value.trim() || 'General Lecture',
      subject: els.subject.value.trim() || 'GATE',
      transcript,
      createdAt: new Date().toISOString(),
    };

    const nextList = [newItem, ...prevList].slice(0, 60);

    // 2. Upsert into user_cloud_state
    const putResp = await fetch(`${sbUrl}/rest/v1/user_cloud_state`, {
      method: 'POST',
      headers: {
        apikey: sbAnon,
        Authorization: `Bearer ${sbAnon}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        user_id: userId,
        state_key: 'lecture_transcripts',
        payload: nextList,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!putResp.ok) throw new Error(`HTTP ${putResp.status}`);
    setStatus('Saved to Supabase! Uploading matching .md notes will auto-merge missed points.');
  } catch (err) {
    setStatus(`Save failed: ${err.message}`, true);
  }
});
