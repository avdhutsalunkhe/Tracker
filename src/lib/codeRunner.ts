export type SupportedLanguage = 'python' | 'c';

export interface CodeRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  compileError?: string;
  durationMs: number;
}

declare global {
  interface Window {
    loadPyodide?: (config?: { indexURL?: string }) => Promise<any>;
  }
}

let pyodidePromise: Promise<any> | null = null;

async function getPyodide(): Promise<any> {
  if (pyodidePromise) return pyodidePromise;

  pyodidePromise = (async () => {
    if (!window.loadPyodide) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Python runtime (Pyodide). Check internet connection.'));
        document.head.appendChild(script);
      });
    }
    if (!window.loadPyodide) {
      throw new Error('Pyodide loader not available.');
    }
    return await window.loadPyodide({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/',
    });
  })();

  try {
    return await pyodidePromise;
  } catch (err) {
    pyodidePromise = null;
    throw err;
  }
}

export async function runPythonCode(code: string, stdin = ''): Promise<CodeRunResult> {
  const start = performance.now();
  try {
    const pyodide = await getPyodide();
    pyodide.globals.set('__user_code__', code);
    pyodide.globals.set('__user_stdin__', stdin);

    const wrapper = `
import sys, io, traceback
_old_out, _old_err, _old_in = sys.stdout, sys.stderr, sys.stdin
_out_buf, _err_buf = io.StringIO(), io.StringIO()
sys.stdout = _out_buf
sys.stderr = _err_buf
sys.stdin = io.StringIO(__user_stdin__)
_ok = True
try:
    exec(compile(__user_code__, '<main.py>', 'exec'), {'__name__': '__main__'})
except Exception:
    _ok = False
    traceback.print_exc()
finally:
    sys.stdout = _old_out
    sys.stderr = _old_err
    sys.stdin = _old_in
(_ok, _out_buf.getvalue(), _err_buf.getvalue())
`;
    const resultProxy = await pyodide.runPythonAsync(wrapper);
    const [ok, stdout, stderr] = resultProxy.toJs();
    resultProxy.destroy?.();

    return {
      ok: Boolean(ok),
      stdout: String(stdout || ''),
      stderr: String(stderr || ''),
      durationMs: Math.round(performance.now() - start),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      stdout: '',
      stderr: (err as Error).message || 'Python execution failed.',
      durationMs: Math.round(performance.now() - start),
    };
  }
}

export async function runCCode(code: string, stdin = ''): Promise<CodeRunResult> {
  const start = performance.now();
  try {
    // Try Vercel serverless proxy first
    const resp = await fetch('/api/run-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'c', code, stdin }),
    });

    if (resp.ok) {
      const data = await resp.json();
      return {
        ok: Boolean(data.ok),
        stdout: data.stdout || '',
        stderr: data.stderr || '',
        compileError: data.compileError || '',
        durationMs: Math.round(performance.now() - start),
      };
    }

    // Fallback to direct Wandbox API (e.g., local Vite dev without Vercel functions)
    const wbResp = await fetch('https://wandbox.org/api/compile.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        compiler: 'gcc-head',
        code,
        stdin,
        options: 'warning,gnu11',
        'compiler-option-raw': '-x c',
      }),
    });

    if (!wbResp.ok) {
      throw new Error(`C compiler returned HTTP ${wbResp.status}`);
    }
    const wbData = await wbResp.json();
    return {
      ok: wbData.status === '0',
      stdout: wbData.program_output || '',
      stderr: wbData.program_error || '',
      compileError: wbData.compiler_error || '',
      durationMs: Math.round(performance.now() - start),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      stdout: '',
      stderr: (err as Error).message || 'Failed to run C code.',
      durationMs: Math.round(performance.now() - start),
    };
  }
}

export async function executeCode(
  language: SupportedLanguage,
  code: string,
  stdin = ''
): Promise<CodeRunResult> {
  if (language === 'python') return runPythonCode(code, stdin);
  return runCCode(code, stdin);
}
