// PostToolUse hook: formats a file right after Claude Code edits or writes it, so formatting never
// drifts and CI never fails on it (owner, 2026-12-02).
// Go files: gofmt. Frontend files: the app's own Prettier, once that app has it installed.
// It never blocks the edit: any problem is ignored and the hook exits 0.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    const file = JSON.parse(input)?.tool_input?.file_path;
    if (!file || !existsSync(file)) return;
    const norm = file.replace(/\\/g, '/');

    if (norm.endsWith('.go')) {
      execFileSync('gofmt', ['-w', file], { stdio: 'ignore', timeout: 20000 });
      return;
    }

    if (!/\.(ts|tsx|js|jsx|mjs|css|json|html|md)$/.test(norm)) return;
    const m = norm.match(/^(.*\/apps\/[^/]+)\//);
    if (!m) return;
    const appDir = m[1];
    const bin = path.join(appDir, 'node_modules', '.bin', process.platform === 'win32' ? 'prettier.cmd' : 'prettier');
    if (!existsSync(bin)) return;
    // On Windows the .cmd shim needs a shell, which splits unquoted paths: quote the file there.
    const target = process.platform === 'win32' ? `"${file}"` : file;
    execFileSync(bin, ['--write', '--log-level', 'silent', target], {
      cwd: appDir,
      stdio: 'ignore',
      timeout: 20000,
      shell: process.platform === 'win32',
    });
  } catch {
    // Formatting is best effort; the edit itself already happened.
  }
});
