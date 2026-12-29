#!/usr/bin/env node
// Whisoo Static Application Security Testing (SAST), Software Composition Analysis (SCA),
// and Security Control Verification Runner.
//
// Usage: npm run security:scan
// Outputs machine-readable JSON report to docs/security/sast-scan-latest.json
// Exits non-zero if any Critical or High security finding is detected.

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_JSON = path.join(ROOT, 'docs', 'security', 'sast-scan-latest.json');

const SCAN_DIRS = ['src', 'public'];
const SKIP_DIRS = new Set(['node_modules', '.git', 'vendor', 'brand']);
const SCAN_EXTS = new Set(['.js', '.mjs', '.cjs', '.html']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (SCAN_EXTS.has(path.extname(ent.name).toLowerCase())) out.push(full);
  }
  return out;
}

const RULES = [
  {
    id: 'WHISOO-SAST-001',
    cwe: 'CWE-95',
    severity: 'high',
    title: 'Dynamic code execution (eval / new Function)',
    pattern: /\b(?:eval\s*\(|new\s+Function\s*\()/g,
  },
  {
    id: 'WHISOO-SAST-002',
    cwe: 'CWE-78',
    severity: 'high',
    title: 'OS command execution in runtime application code',
    scope: 'src',
    pattern: /\b(?:child_process|execSync\s*\(|spawnSync\s*\()/g,
  },
  {
    id: 'WHISOO-SAST-003',
    cwe: 'CWE-798',
    severity: 'critical',
    title: 'Hardcoded secret / live API key / private key material',
    pattern: /(?:AKIA[0-9A-Z]{16}|sk_live_[0-9a-zA-Z]{16,}|re_[0-9a-zA-Z]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/g,
  },
  {
    id: 'WHISOO-SAST-004',
    cwe: 'CWE-295',
    severity: 'high',
    title: 'Disabled TLS certificate verification',
    pattern: /(?:rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0)/g,
  },
  {
    id: 'WHISOO-SAST-005',
    cwe: 'CWE-327',
    severity: 'high',
    title: 'Deprecated unauthenticated cipher (crypto.createCipher)',
    pattern: /\bcrypto\.createCipher\s*\(/g,
  },
  {
    id: 'WHISOO-SAST-006',
    cwe: 'CWE-89',
    severity: 'high',
    title: 'Potential interpolated SQL statement in prepare/exec',
    scope: 'src',
    pattern: /\.prepare\s*\(\s*`[^`]*\$\{/g,
  },
  {
    id: 'WHISOO-SAST-007',
    cwe: 'CWE-79',
    severity: 'medium',
    title: 'Use of document.write()',
    pattern: /\bdocument\.write\s*\(/g,
  },
];

function runSast() {
  const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d)));
  const findings = [];
  let totalLines = 0;

  for (const abs of files) {
    const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
    const content = fs.readFileSync(abs, 'utf8');
    const lines = content.split('\n');
    totalLines += lines.length;

    for (const rule of RULES) {
      if (rule.scope && !rel.startsWith(`${rule.scope}/`)) continue;
      rule.pattern.lastIndex = 0;
      let match;
      while ((match = rule.pattern.exec(content)) !== null) {
        const prefix = content.slice(0, match.index);
        const lineNum = prefix.split('\n').length;
        findings.push({
          ruleId: rule.id,
          cwe: rule.cwe,
          severity: rule.severity,
          title: rule.title,
          file: rel,
          line: lineNum,
          snippet: (lines[lineNum - 1] || '').trim().slice(0, 120),
        });
      }
    }
  }

  return {
    filesScanned: files.length,
    linesScanned: totalLines,
    rulesEvaluated: RULES.length,
    findings,
  };
}

function verifySecurityControls() {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'src', 'server.js'), 'utf8');
  const zoomSrc = fs.readFileSync(path.join(ROOT, 'src', 'zoom.js'), 'utf8');
  const checks = [
    { id: 'CTRL-HSTS', name: 'HSTS header enforced (Strict-Transport-Security)', pass: /Strict-Transport-Security/.test(serverSrc) },
    { id: 'CTRL-NOSNIFF', name: 'X-Content-Type-Options: nosniff enforced', pass: /X-Content-Type-Options',\s*'nosniff'/.test(serverSrc) },
    { id: 'CTRL-REFERRER', name: 'Referrer-Policy header enforced', pass: /Referrer-Policy/.test(serverSrc) },
    { id: 'CTRL-CSP', name: 'Content-Security-Policy enforced on all routes', pass: /Content-Security-Policy/.test(serverSrc) },
    { id: 'CTRL-ADMIN-FRAME', name: "Admin console locked with frame-ancestors 'none'", pass: /frame-ancestors 'none'/.test(serverSrc) },
    { id: 'CTRL-ZOOM-GCM', name: 'Zoom x-zoom-app-context decrypted via AES-256-GCM', pass: /aes-256-gcm/.test(zoomSrc) },
    { id: 'CTRL-ZOOM-HMAC', name: 'Zoom webhook verified via timingSafeEqual HMAC-SHA256', pass: /timingSafeEqual/.test(zoomSrc) && /sha256/.test(zoomSrc) },
    { id: 'CTRL-NO-XPOWERED', name: 'x-powered-by header disabled', pass: /app\.disable\('x-powered-by'\)/.test(serverSrc) },
  ];
  return checks;
}

function runNpmAudit() {
  try {
    const raw = execSync('npm audit --json', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const parsed = JSON.parse(raw);
    return {
      status: 'ok',
      vulnerabilities: parsed.metadata?.vulnerabilities || { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
      dependencies: parsed.metadata?.dependencies || {},
    };
  } catch (err) {
    try {
      const parsed = JSON.parse(String(err.stdout || '{}'));
      return {
        status: 'findings',
        vulnerabilities: parsed.metadata?.vulnerabilities || {},
        dependencies: parsed.metadata?.dependencies || {},
      };
    } catch {
      return { status: 'error', error: String(err?.message || err) };
    }
  }
}

function runSecurityTests() {
  try {
    const out = execSync('node --test test/embed-core.test.js test/zoom-app.test.js test/billing.test.js', {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const passMatch = out.match(/ℹ pass (\d+)/);
    const failMatch = out.match(/ℹ fail (\d+)/);
    return {
      status: 'pass',
      passed: passMatch ? Number(passMatch[1]) : 0,
      failed: failMatch ? Number(failMatch[1]) : 0,
    };
  } catch (err) {
    return { status: 'fail', error: String(err?.message || err).slice(0, 300) };
  }
}

function gitInfo() {
  try {
    const commit = execSync('git rev-parse --short=7 HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
    return { commit, branch };
  } catch {
    return { commit: 'unknown', branch: 'unknown' };
  }
}

const startedAt = new Date().toISOString();
const sast = runSast();
const controls = verifySecurityControls();
const npmAudit = runNpmAudit();
const securityTests = runSecurityTests();
const git = gitInfo();

const summary = {
  critical: sast.findings.filter((f) => f.severity === 'critical').length + Number(npmAudit.vulnerabilities?.critical || 0),
  high: sast.findings.filter((f) => f.severity === 'high').length + Number(npmAudit.vulnerabilities?.high || 0),
  medium: sast.findings.filter((f) => f.severity === 'medium').length + Number(npmAudit.vulnerabilities?.moderate || 0),
  low: sast.findings.filter((f) => f.severity === 'low').length + Number(npmAudit.vulnerabilities?.low || 0),
  controlsPassed: controls.filter((c) => c.pass).length,
  controlsTotal: controls.length,
  securityTestsPassed: securityTests.passed || 0,
  securityTestsFailed: securityTests.failed || 0,
};

const report = {
  tool: 'Whisoo SAST + SCA Security Scanner',
  scannedAt: startedAt,
  nodeVersion: process.version,
  git,
  summary,
  sast,
  controls,
  npmAudit,
  securityTests,
};

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(
  `[security:scan] ${sast.filesScanned} files (${sast.linesScanned} lines) | SAST findings: ${sast.findings.length} | npm audit vulns: ${npmAudit.vulnerabilities?.total ?? 'err'} | Controls: ${summary.controlsPassed}/${summary.controlsTotal} | Security tests: ${summary.securityTestsPassed} pass, ${summary.securityTestsFailed} fail`,
);

const failedControls = controls.filter((c) => !c.pass).length;
if (summary.critical > 0 || summary.high > 0 || failedControls > 0 || securityTests.status !== 'pass') {
  console.error('[security:scan] FAILED security gate');
  process.exit(1);
}
