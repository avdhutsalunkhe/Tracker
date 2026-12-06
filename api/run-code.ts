interface RunCodeBody {
  language?: string;
  code?: string;
  stdin?: string;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body: RunCodeBody =
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};

    const language = (body.language || 'c').toLowerCase();
    const code = body.code || '';
    const stdin = body.stdin || '';

    if (!code.trim()) {
      res.status(400).json({ error: 'Code cannot be empty.' });
      return;
    }

    if (language !== 'c' && language !== 'cpp') {
      res.status(400).json({ error: 'Only C/C++ is executed on the server; Python runs via Pyodide.' });
      return;
    }

    const compiler = language === 'cpp' ? 'gcc-head' : 'gcc-head';
    const options = language === 'c' ? 'warning,gnu11' : 'warning,c++17';

    const resp = await fetch('https://wandbox.org/api/compile.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        compiler,
        code,
        stdin,
        options,
        'compiler-option-raw': language === 'c' ? '-x c' : '',
      }),
    });

    if (!resp.ok) {
      const txt = await resp.text();
      res.status(502).json({ error: `Compiler service error (${resp.status}): ${txt}` });
      return;
    }

    const data = await resp.json();
    res.status(200).json({
      ok: data.status === '0',
      status: data.status,
      stdout: data.program_output || '',
      stderr: data.program_error || '',
      compileError: data.compiler_error || '',
      compileOutput: data.compiler_output || '',
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to execute code.' });
  }
}
