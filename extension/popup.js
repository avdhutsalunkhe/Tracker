const ids = ['topic', 'subject', 'geminiKey', 'groqKey', 'sbUrl', 'sbAnon', 'userId'];
const els = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
const sbEmailEl = document.getElementById('sbEmail');
const sbPassEl = document.getElementById('sbPass');
const loginBtn = document.getElementById('loginBtn');
let sbAccessToken = '';
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const saveBtn = document.getElementById('saveBtn');
const copyBtn = document.getElementById('copyBtn');
const clearBtn = document.getElementById('clearBtn');
const toggleSettingsBtn = document.getElementById('toggleSettingsBtn');
const saveKeysBtn = document.getElementById('saveKeysBtn');
const mainPanel = document.getElementById('mainPanel');
const settingsPanel = document.getElementById('settingsPanel');
const siteBadge = document.getElementById('siteBadge');
const wordCountEl = document.getElementById('wordCount');
const statusEl = document.getElementById('status');
const transcriptBox = document.getElementById('transcriptBox');

function setStatus(msg, isErr = false) {
  statusEl.style.color = isErr ? '#f87171' : '#34d399';
  statusEl.textContent = msg;
}

function updateWordCount() {
  const txt = transcriptBox.value.trim();
  const words = txt ? txt.split(/\s+/).length : 0;
  wordCountEl.textContent = `${words} words`;
}

function showPanel(which) {
  const isSettings = which === 'settings';
  mainPanel.classList.toggle('active', !isSettings);
  settingsPanel.classList.toggle('active', isSettings);
  toggleSettingsBtn.textContent = isSettings ? '← Back' : '⚙ Keys';
}

toggleSettingsBtn.addEventListener('click', () => {
  showPanel(settingsPanel.classList.contains('active') ? 'main' : 'settings');
});

saveKeysBtn.addEventListener('click', async () => {
  const cfg = Object.fromEntries(ids.map((id) => [id, els[id].value.trim()]));
  await chrome.storage.local.set(cfg);
  showPanel('main');
  setStatus('API & Supabase keys saved.');
});

loginBtn.addEventListener('click', async () => {
  const sbUrl = els.sbUrl.value.trim().replace(/\/$/, '');
  const sbAnon = els.sbAnon.value.trim();
  const email = sbEmailEl.value.trim();
  const password = sbPassEl.value;
  if (!sbUrl || !sbAnon || !email || !password) {
    setStatus('Enter Supabase URL, Anon Key, Email & Password.', true);
    return;
  }
  setStatus('Signing in to Supabase...');
  try {
    const resp = await fetch(`${sbUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: sbAnon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const json = await resp.json();
    if (!resp.ok || !json?.user?.id || !json?.access_token) {
      throw new Error(json?.error_description || json?.msg || `HTTP ${resp.status}`);
    }
    els.userId.value = json.user.id;
    sbAccessToken = json.access_token;
    await chrome.storage.local.set({ userId: json.user.id, sbAccessToken });
    setStatus(`Signed in as ${email}! User ID & token saved.`);
  } catch (err) {
    setStatus(`Sign-in failed: ${err.message}`, true);
  }
});

copyBtn.addEventListener('click', async () => {
  if (!transcriptBox.value.trim()) return;
  await navigator.clipboard.writeText(transcriptBox.value.trim());
  setStatus('Transcript copied to clipboard.');
});

clearBtn.addEventListener('click', async () => {
  transcriptBox.value = '';
  updateWordCount();
  await chrome.storage.local.set({ liveTranscript: '' });
  setStatus('Cleared transcript box.');
});

transcriptBox.addEventListener('input', updateWordCount);

// Load saved settings & live transcript; pre-fill from local config.local.js (.env) if empty
const localEnv = window.__EXT_CONFIG__ || {};
chrome.storage.local.get([...ids, 'sbAccessToken', 'isRecording', 'liveTranscript', 'lastPwTopic'], async (data) => {
  if (data.sbAccessToken) sbAccessToken = data.sbAccessToken;
  for (const id of ids) {
    if (data[id]) {
      els[id].value = data[id];
    } else if (localEnv[id]) {
      els[id].value = localEnv[id];
      chrome.storage.local.set({ [id]: localEnv[id] });
    }
  }
  if (data.liveTranscript) {
    transcriptBox.value = data.liveTranscript;
    updateWordCount();
  }

  if (data.isRecording) {
    startBtn.style.display = 'none';
    stopBtn.style.display = 'block';
    siteBadge.textContent = 'RECORDING';
    siteBadge.className = 'pill rec';
    setStatus('Capturing tab audio (headphones pass-through active)...');
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const onPw = Boolean(tab?.url && /^https:\/\/([a-z0-9-]+\.)?pw\.live\//i.test(tab.url));
  if (onPw) {
    siteBadge.textContent = 'PW.LIVE DETECTED';
    siteBadge.className = 'pill live';
    if (!els.topic.value.trim()) {
      els.topic.value = (data.lastPwTopic || tab.title || 'PW Lecture').trim();
    }
    if (els.geminiKey.value.trim() || els.groqKey.value.trim()) {
      setStatus('pw.live detected — auto-starting Gemini 3.5 Transcribe Live...');
      startBtn.click();
    } else {
      showPanel('settings');
      setStatus('pw.live detected! Save your Gemini & Supabase keys first.', true);
    }
  } else if (!els.geminiKey.value.trim() && !els.groqKey.value.trim()) {
    showPanel('settings');
  }
});

for (const id of ids) {
  els[id].addEventListener('change', () => {
    chrome.storage.local.set({ [id]: els[id].value.trim() });
  });
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.liveTranscript) {
    transcriptBox.value = changes.liveTranscript.newValue || '';
    updateWordCount();
  }
  if (changes.liveStatus && changes.liveStatus.newValue) {
    setStatus(changes.liveStatus.newValue);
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
      siteBadge.textContent = 'RECORDING';
      siteBadge.className = 'pill rec';
      setStatus('Recording & transcribing with Gemini 3.5...');
    }
  );
});

stopBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'POPUP_STOP' }, (res) => {
    startBtn.style.display = 'block';
    stopBtn.style.display = 'none';
    siteBadge.textContent = 'STOPPED';
    siteBadge.className = 'pill';
    if (res?.transcript) {
      transcriptBox.value = res.transcript;
      updateWordCount();
    }
    setStatus('Stopped. Click Save to store in Supabase DB.');
  });
});

saveBtn.addEventListener('click', async () => {
  const sbUrl = els.sbUrl.value.trim().replace(/\/$/, '');
  const sbAnon = els.sbAnon.value.trim();
  const userId = els.userId.value.trim();
  const transcript = transcriptBox.value.trim();

  if (!sbUrl || !sbAnon || !userId || !transcript) {
    setStatus('Fill Supabase keys in ⚙ Keys & record a transcript first.', true);
    return;
  }

  setStatus('Saving transcript to Supabase...');
  const authBearer = sbAccessToken || sbAnon;
  try {
    const getResp = await fetch(
      `${sbUrl}/rest/v1/user_cloud_state?user_id=eq.${encodeURIComponent(userId)}&state_key=eq.lecture_transcripts&select=payload`,
      { headers: { apikey: sbAnon, Authorization: `Bearer ${authBearer}` } }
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

    const putResp = await fetch(`${sbUrl}/rest/v1/user_cloud_state`, {
      method: 'POST',
      headers: {
        apikey: sbAnon,
        Authorization: `Bearer ${authBearer}`,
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
