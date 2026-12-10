chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'START_CAPTURE') {
    startTabRecording(msg)
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }
  if (msg?.type === 'STOP_CAPTURE') {
    stopTabRecording();
    sendResponse({ ok: true });
    return true;
  }
});

let mediaStream = null;
let audioCtx = null;
let captureConfig = null;
let stopRequested = false;
let activeRecorder = null;
let sliceTimer = null;
let chunkCounter = 0;

async function startTabRecording({ streamId, geminiKey, groqKey, topic, subject }) {
  stopTabRecording();
  stopRequested = false;
  chunkCounter = 0;
  captureConfig = { geminiKey, groqKey, topic, subject };

  mediaStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
      },
    },
    video: false,
  });

  // Pass-through to headphones / speakers so user hears the lecture normally
  audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(mediaStream);
  source.connect(audioCtx.destination);

  recordNextStandaloneChunk();
}

/**
 * Records standalone 15-second WebM segments (stop & restart each cycle)
 * so EVERY chunk has a complete WebM EBML header for Gemini & Groq Whisper.
 */
function recordNextStandaloneChunk() {
  if (stopRequested || !mediaStream) return;

  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';

  const recorder = new MediaRecorder(mediaStream, { mimeType });
  activeRecorder = recorder;
  const parts = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) parts.push(ev.data);
  };

  recorder.onstop = async () => {
    if (parts.length > 0) {
      const fullBlob = new Blob(parts, { type: mimeType });
      if (fullBlob.size >= 1500) {
        chunkCounter += 1;
        const n = chunkCounter;
        chrome.runtime.sendMessage({
          type: 'TRANSCRIBE_STATUS',
          status: `Transcribing chunk #${n}...`,
        });
        const result = await transcribeChunk(fullBlob, captureConfig);
        if (result.text) {
          chrome.runtime.sendMessage({
            type: 'TRANSCRIPT_CHUNK',
            text: result.text,
            status: `Chunk #${n} transcribed via ${result.provider}`,
          });
        } else {
          chrome.runtime.sendMessage({
            type: 'TRANSCRIBE_STATUS',
            status: result.error || `Chunk #${n}: no speech detected`,
          });
        }
      }
    }
    if (!stopRequested) {
      recordNextStandaloneChunk();
    }
  };

  recorder.start();
  sliceTimer = setTimeout(() => {
    if (recorder.state === 'recording') {
      recorder.stop();
    }
  }, 15000);
}

function stopTabRecording() {
  stopRequested = true;
  if (sliceTimer) {
    clearTimeout(sliceTimer);
    sliceTimer = null;
  }
  try {
    if (activeRecorder && activeRecorder.state === 'recording') {
      activeRecorder.stop();
    }
  } catch {}
  try {
    mediaStream?.getTracks().forEach((t) => t.stop());
  } catch {}
  try {
    audioCtx?.close();
  } catch {}
  activeRecorder = null;
  mediaStream = null;
  audioCtx = null;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      resolve(res.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function transcribeChunk(blob, cfg) {
  const base64Audio = await blobToBase64(blob);
  if (!base64Audio) return { text: '', error: 'Empty audio chunk' };

  const promptText = `Transcribe this GATE CS/DA lecture audio accurately for topic "${cfg?.topic || 'Lecture'}". Preserve technical terms, formulas, and code names. Output plain text only (no filler).`;
  let lastError = '';

  // 1. Gemini Interactions / GenerateContent API (standalone audio/webm)
  if (cfg?.geminiKey) {
    try {
      const key = cfg.geminiKey.trim();
      if (key.startsWith('AQ.')) {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'gemini-3.5-flash-lite',
              input: [
                { type: 'text', text: promptText },
                { type: 'audio', data: base64Audio, mime_type: 'audio/webm' },
              ],
            }),
          }
        );
        if (resp.ok) {
          const json = await resp.json();
          const steps = Array.isArray(json?.steps) ? json.steps : [];
          const outStep = [...steps].reverse().find((s) => s?.type === 'model_output');
          const txt = outStep?.content?.[0]?.text?.trim();
          if (txt) return { text: txt, provider: 'Gemini' };
        } else {
          lastError = `Gemini HTTP ${resp.status}`;
        }
      } else {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: promptText },
                    { inline_data: { mime_type: 'audio/webm', data: base64Audio } },
                  ],
                },
              ],
            }),
          }
        );
        if (resp.ok) {
          const json = await resp.json();
          const txt = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (txt) return { text: txt, provider: 'Gemini' };
        } else {
          lastError = `Gemini HTTP ${resp.status}`;
        }
      }
    } catch (e) {
      lastError = e?.message || 'Gemini error';
    }
  }

  // 2. Groq Whisper backup (whisper-large-v3-turbo)
  if (cfg?.groqKey) {
    try {
      const form = new FormData();
      form.append('file', blob, 'lecture_chunk.webm');
      form.append('model', 'whisper-large-v3-turbo');
      const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.groqKey.trim()}` },
        body: form,
      });
      if (resp.ok) {
        const json = await resp.json();
        const txt = (json?.text || '').trim();
        if (txt) return { text: txt, provider: 'Groq Whisper' };
      } else {
        lastError = `Groq Whisper HTTP ${resp.status}`;
      }
    } catch (e) {
      lastError = e?.message || 'Groq error';
    }
  }

  return { text: '', error: lastError };
}
