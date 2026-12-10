chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'START_CAPTURE') {
    startTabRecording(msg).then(() => sendResponse({ ok: true })).catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }
  if (msg?.type === 'STOP_CAPTURE') {
    stopTabRecording();
    sendResponse({ ok: true });
    return true;
  }
});

let mediaRecorder = null;
let mediaStream = null;
let audioCtx = null;
let captureConfig = null;
let stopRequested = false;

async function startTabRecording({ streamId, geminiKey, groqKey, topic, subject }) {
  stopTabRecording();
  stopRequested = false;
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

  // Route audio back to speakers so the user can still hear the lecture
  audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(mediaStream);
  source.connect(audioCtx.destination);

  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';

  mediaRecorder = new MediaRecorder(mediaStream, { mimeType });
  mediaRecorder.ondataavailable = async (ev) => {
    if (!ev.data || ev.data.size < 1500) return;
    const text = await transcribeChunk(ev.data, captureConfig);
    if (text) {
      chrome.runtime.sendMessage({ type: 'TRANSCRIPT_CHUNK', text });
    }
  };

  // Emit 25-second chunks for continuous live transcription
  mediaRecorder.start(25000);
}

function stopTabRecording() {
  stopRequested = true;
  try {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
  } catch {}
  try {
    mediaStream?.getTracks().forEach((t) => t.stop());
  } catch {}
  try {
    audioCtx?.close();
  } catch {}
  mediaRecorder = null;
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
  if (!base64Audio) return '';

  const promptText = `Transcribe this GATE CS/DA lecture audio accurately for topic "${cfg?.topic || 'Lecture'}". Preserve exact technical terms, formulas, and code names. Output clean plain text only.`;

  // 1. Gemini 3.5 Transcribe Live / Interactions API
  if (cfg?.geminiKey) {
    try {
      const key = cfg.geminiKey.trim();
      if (key.startsWith('AQ.')) {
        for (const modelName of ['gemini-3.5-transcribe-live', 'gemini-3.5-flash-lite']) {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: modelName,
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
            if (txt) return txt;
          }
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
          if (txt) return txt;
        }
      }
    } catch {
      // fall through to Groq Whisper backup
    }
  }

  // 2. Groq Whisper backup (whisper-large-v3-turbo)
  if (cfg?.groqKey && !stopRequested) {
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
        return (json?.text || '').trim();
      }
    } catch {
      // ignore
    }
  }

  return '';
}
