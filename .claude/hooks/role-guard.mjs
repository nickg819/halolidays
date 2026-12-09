#!/usr/bin/env node
// PreToolUse guard for the nine roles. Usage: node .claude/hooks/role-guard.mjs <role>
// Reads the hook JSON on stdin. Exit 0 allows; exit 2 blocks and tells the role why.
import fs from 'node:fs';
import path from 'node:path';

const role = process.argv[2];
const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
const tool = input.tool_name || '';
const ti = input.tool_input || {};
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const agentId = input.agent_id || input.session_id || 'unknown';

function block(msg) {
  process.stderr.write(`[${role}] blocked: ${msg}. Report this to the orchestrator; do not work around it.\n`);
  process.exit(2);
}
const allow = () => process.exit(0);

const rel = (p) => path.relative(root, path.resolve(root, p || '')).split(path.sep).join('/');
const outside = (r) => r.startsWith('..') || path.isAbsolute(r);

// Never touched by any role.
const PROTECTED = [
  /^\.github\//, /^\.claude\//, /(^|\/)\.env/, /\.(key|pem|p12)$/, /(^|\/)secrets?\//,
  /^node_modules\//, /^coverage\//, /^playwright-report\//, /^test-results\//,
  /^index\.html$/, /^CNAME$/, /^\.nojekyll$/, /^set-current\.sh$/,
];
const isProtected = (r) => PROTECTED.some((re) => re.test(r));

const BACKEND = [/^supabase\//];
const FRONTEND = [/^js\//, /^host\//, /^\d{4}\//];
const TESTS = [/^tests\//, /\.(test|spec)\.(m?js|ts)$/, /^supabase\/tests\//];
const inAny = (r, list) => list.some((re) => re.test(r));

const lockFile = path.join(root, '.claude/locks/blueprint.lock');
const lockedBlueprints = () =>
  fs.existsSync(lockFile) ? fs.readFileSync(lockFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean) : [];

// ---------- shell rules ----------
const READ_CMDS = new Set(['ls', 'cat', 'head', 'tail', 'grep', 'rg', 'wc', 'sort', 'uniq', 'tree', 'pwd', 'file', 'stat', 'jq', 'diff', 'cut', 'echo', 'basename', 'dirname', 'realpath']);
const GIT_READ = new Set(['log', 'show', 'diff', 'status', 'ls-files', 'blame', 'rev-parse', 'branch', 'tag']);

function segments(cmd) {
  if (/[\n`]|\$\(|<\(|>\(/.test(cmd)) block('command substitution or multi-line shell is not allowed');
  const c = cmd.replace(/\s2>&1/g, '').replace(/\s2>\/dev\/null/g, '');
  if (/[<>]/.test(c)) block('shell redirects are not allowed');
  if (/(^|[^&])&([^&]|$)/.test(c)) block('background jobs are not allowed');
  return c.split(/&&|\|\||;|\|/).map((s) => s.trim()).filter(Boolean);
}

function isReadSegment(s) {
  const w = s.split(/\s+/);
  const [cmd, sub] = w;
  if (READ_CMDS.has(cmd)) return true;
  if (cmd === 'sed') return w.includes('-n') && !w.some((x) => /^-i/.test(x) || x === '--in-place');
  if (cmd === 'find') return !w.some((x) => /^-(exec|execdir|delete|ok|okdir|fprint|fprintf|fls)$/.test(x));
  if (cmd === 'git') {
    if (!GIT_READ.has(sub)) return false;
    if (sub === 'branch') return w.length === 2 || w.slice(2).every((x) => /^(-a|-r|-v|-vv|--list|--show-current)$/.test(x));
    if (sub === 'tag') return w.length === 2 || w.slice(2).every((x) => /^(-l|--list)$/.test(x) || !x.startsWith('-') && w.includes('-l'));
    return !w.includes('--output');
  }
  if (cmd === 'npm') return ['ls', 'view', 'outdated', 'audit'].includes(sub) && !w.includes('fix');
  return false;
}

const CHECK = [
  /^npm (run )?(lint|typecheck|test|e2e)( .*)?$/, /^npm test( .*)?$/,
  /^npx (vitest|eslint|tsc|serve)( .*)?$/, /^npx playwright test( .*)?$/,
  /^node tests\/[\w./-]+( .*)?$/,
  /^supabase (start|stop|status|db reset|test db)( .*)?$/,
];
const isCheckSegment = (s) => CHECK.some((re) => re.test(s)) && !/--fix\b|-u\b|--update-snapshots/.test(s) || false;

function checkBash(mode) {
  const cmd = String(ti.command || '');
  for (const s of segments(cmd)) {
    if (/^git\s+(commit|push|merge|rebase|reset|checkout|switch|tag\s+-a|tag\s+\S+$|add|rm|mv|stash|cherry-pick)/.test(s)) block('only the orchestrator runs git writes');
    if (/^(npm|npx|yarn|pnpm)\s+(i|install|add|uninstall|remove|update|publish)\b/.test(s)) block('only the orchestrator adds packages');
    const ok = mode === 'read' ? isReadSegment(s) : isReadSegment(s) || isCheckSegment(s);
    if (!ok) block(`"${s}" is not on this role's command list`);
  }
  allow();
}

// ---------- file rules ----------
function filePathOf() {
  return ti.file_path || ti.notebook_path || ti.path || '';
}
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS']);

function manifests() {
  const dir = path.join(root, 'docs/manifests');
  if (!fs.existsSync(dir)) return {};
  const out = {};
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.txt'))) {
    out[f.replace(/\.txt$/, '')] = fs.readFileSync(path.join(dir, f), 'utf8')
      .split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  }
  return out;
}

function claimForEngineer(r, folders) {
  if (!inAny(r, folders)) block(`${r} is outside this engineer's folders`);
  const m = manifests();
  const feature = Object.keys(m).find((k) => m[k].includes(r));
  if (!feature) block(`${r} is not in any feature manifest`);
  const claimDir = path.join(root, '.claude/claims');
  fs.mkdirSync(claimDir, { recursive: true });
  const claimPath = path.join(claimDir, feature);
  try {
    fs.writeFileSync(claimPath, `${agentId}\n${role}\n`, { flag: 'wx' });
  } catch {
    const owner = fs.readFileSync(claimPath, 'utf8').split('\n')[0];
    if (owner !== agentId) block(`feature "${feature}" is claimed by another engineer`);
  }
  allow();
}

function checkWrite(r) {
  switch (role) {
    case 'story-writer':
      if (!/^stories\/[\w.-]+\.md$/.test(r)) block('Story Writer writes only stories/*.md');
      return allow();
    case 'architect':
      if (!/^docs\/blueprint\/[\w.-]+\.md$/.test(r)) block('Architect writes only docs/blueprint/*.md');
      if (lockedBlueprints().includes(r)) block(`${r} is locked; start a new draft file instead`);
      return allow();
    case 'scaffold-builder': {
      if (tool !== 'Write') block('Scaffold Builder creates files only');
      if (fs.existsSync(path.join(root, r))) block(`${r} already exists; Scaffold Builder creates new files only`);
      if (!(inAny(r, BACKEND) || inAny(r, FRONTEND) || inAny(r, TESTS) || /^docs\/manifests\/[\w-]+\.txt$/.test(r) || /^(package\.json|eslint\.config\.js|jsconfig\.json|vitest\.config\.js|playwright\.config\.js)$/.test(r)))
        block(`${r} is outside the scaffold paths`);
      return allow();
    }
    case 'backend-engineer':
      return claimForEngineer(r, BACKEND);
    case 'frontend-engineer':
      return claimForEngineer(r, FRONTEND);
    case 'test-verifier':
      if (!inAny(r, TESTS)) block('Test Verifier writes only test files');
      return allow();
    case 'release-manager':
      if (r === 'CHANGELOG.md' || /^docs\/release\/[\w.-]+\.md$/.test(r)) return allow();
      if (r === 'package.json' && tool === 'Edit' && /"version"/.test(ti.old_string || '') && /^\s*"version":\s*"[^"]+",?\s*$/.test(ti.new_string || '') && /^\s*"version":\s*"[^"]+",?\s*$/.test(ti.old_string || ''))
        return allow();
      return block('Release Manager writes only CHANGELOG.md, docs/release/, and the package.json version line');
    default:
      return block('this role is read-only');
  }
}

function checkRead(r) {
  if (role === 'scaffold-builder') {
    if (tool !== 'Read') block('Scaffold Builder reads only the locked blueprint');
    if (!lockedBlueprints().includes(r)) block('Scaffold Builder reads only the locked blueprint');
  }
  if (role === 'security-auditor' && tool === 'Read' && !/^(package\.json|package-lock\.json)$/.test(r))
    block('Security Auditor reads only the diff (git diff) and the dependency manifest');
  allow();
}

// ---------- dispatch ----------
const READ_ONLY = new Set(['researcher', 'validator', 'security-auditor']);

if (tool === 'Bash') {
  if (['story-writer', 'architect', 'scaffold-builder'].includes(role)) block('this role has no shell');
  if (role === 'security-auditor') {
    for (const s of segments(String(ti.command || '')))
      if (!/^git (diff|log|show|status)( .*)?$/.test(s) && !/^npm (audit|ls)( .*)?$/.test(s) && !/^(grep|head|tail|wc|sort|uniq|cat package(-lock)?\.json)( .*)?$/.test(s) || /fix/.test(s))
        block(`"${s}" is not on the Security Auditor's command list`);
    allow();
  }
  checkBash(READ_ONLY.has(role) || role === 'release-manager' ? 'read' : 'check');
}

if (WRITE_TOOLS.has(tool)) {
  if (READ_ONLY.has(role)) block('this role is read-only');
  const r = rel(filePathOf());
  if (outside(r)) block('path is outside the repo');
  if (isProtected(r)) block(`${r} is protected`);
  checkWrite(r);
}

if (READ_TOOLS.has(tool)) {
  const r = rel(filePathOf() || '.');
  if (outside(r)) block('path is outside the repo');
  if (/(^|\/)\.env|\.(key|pem|p12)$/.test(r)) block('secrets are never read');
  checkRead(r);
}

if (/^(WebFetch|WebSearch)$/.test(tool)) {
  if (!['researcher', 'architect', 'security-auditor'].includes(role)) block('no web access for this role');
  allow();
}

if (/^mcp__/.test(tool) || /^(Agent|Task)$/.test(tool)) block('roles do not call MCP tools or start agents');

allow();
