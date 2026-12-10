(() => {
  if (document.getElementById('tracker-pw-pill')) return;

  const pill = document.createElement('div');
  pill.id = 'tracker-pw-pill';
  pill.style.cssText = [
    'position:fixed',
    'bottom:18px',
    'right:18px',
    'z-index:999999',
    'display:flex',
    'align-items:center',
    'gap:8px',
    'padding:8px 12px',
    'border-radius:999px',
    'background:rgba(15,23,42,0.92)',
    'color:#f8fafc',
    'border:1px solid rgba(99,102,241,0.5)',
    'box-shadow:0 8px 24px rgba(0,0,0,0.35)',
    'font-family:system-ui,sans-serif',
    'font-size:11px',
    'font-weight:700',
    'backdrop-filter:blur(8px)',
    'cursor:default',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText =
    'width:8px;height:8px;border-radius:999px;background:#22c55e;display:inline-block;';

  const label = document.createElement('span');
  label.textContent = 'PW Detected · Click Tracker Extension Icon to Record';

  const closeBtn = document.createElement('button');
  closeBtn.textContent = '×';
  closeBtn.style.cssText =
    'background:transparent;border:0;color:#94a3b8;font-size:14px;cursor:pointer;padding:0 2px;line-height:1;';
  closeBtn.onclick = () => pill.remove();

  pill.append(dot, label, closeBtn);
  document.body.appendChild(pill);
})();
