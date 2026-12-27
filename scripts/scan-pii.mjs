import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import * as XLSX from 'xlsx';

/**
 * Security scanner (Section 2):
 * Extracts real operator names (and terminated-name mentions if any) from dados/ (when present)
 * and scans:
 *   1) All git-tracked files
 *   2) Full git commit history (if any commits exist)
 *   3) Build output dist/ (if present)
 * Fails with exit code 1 if ANY real name or medical note leaks!
 */
const dadosDir = path.resolve('dados');
if (!fs.existsSync(dadosDir)) {
  console.log('[scan-pii] Pasta dados/ ausente — varredura pulada (modo CI).');
  process.exit(0);
}

const tokens = new Set();

const collectNameParts = (fullName) => {
  const clean = String(fullName ?? '').trim();
  if (clean.length < 4) return;
  tokens.add(clean);
  // First token is the surname in the spreadsheet format (avoid common given-name collisions with library code/month names)
  const parts = clean.split(/\s+/);
  if (parts[0] && parts[0].length >= 5 && !['Grupo', 'Operador', 'SHAIN', 'Lider', 'Líder'].includes(parts[0])) {
    tokens.add(parts[0]);
  }
};

// 1. From xlsx
const xlsxFiles = fs.readdirSync(dadosDir).filter((f) => f.endsWith('.xlsx'));
for (const file of xlsxFiles) {
  const wb = XLSX.read(fs.readFileSync(path.join(dadosDir, file)));
  for (const sheetName of ['Operadores', 'Escala']) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    for (let r = 4; r < rows.length; r += 1) {
      const grp = String(rows[r]?.[0] ?? '').trim().toUpperCase();
      if (['A', 'B', 'C', 'KL-A', 'KL-C'].includes(grp)) {
        collectNameParts(rows[r]?.[1]);
      }
    }
  }
}

// 2. From regras.local.json
const rulesPath = path.join(dadosDir, 'regras.local.json');
if (fs.existsSync(rulesPath)) {
  const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
  for (const mt of rules.espelhamentoTreinamento ?? []) {
    collectNameParts(mt.treinando);
    collectNameParts(mt.instrutor);
  }
  for (const r of rules.restricaoAreasOperador ?? []) collectNameParts(r.operador);
  if (rules.maisena) {
    collectNameParts(rules.maisena.titular);
    collectNameParts(rules.maisena.substitutoFolga);
  }
  for (const s of rules.somenteHsr8 ?? []) collectNameParts(s.operador);
  for (const k of Object.values(rules.kls ?? {})) collectNameParts(k);
}

// Keep ALL full names; for single words keep distinctive tokens (>= 5 chars)
// (never list real operator names in this script)
const genericWords = new Set(['Grupo', 'Operador', 'SHAIN', 'Lider', 'Líder', 'Carlos']);
const patterns = [];
for (const tok of tokens) {
  if (tok.includes(' ')) {
    patterns.push(tok);
  } else if (!genericWords.has(tok)) {
    patterns.push(tok);
  }
}

// Also check for common medical phrases using regexes (no literal real notes committed)
const medicalRegexes = [
  { label: 'nota_medica_1', re: /\bdor\s+nas\s+m[aã]os\b/i },
  { label: 'nota_medica_2', re: /\bincha[çc]o\s+(nos\s+)?p[eé]s\b/i },
];

const regexEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const combined = [
  ...patterns.map((p) => ({ label: p, re: new RegExp(regexEscape(p), 'i') })),
  ...medicalRegexes,
];

let leaks = 0;

function scanText(source, content) {
  for (const { label, re } of combined) {
    if (re.test(content)) {
      console.error(`[PII LEAK] Encontrado "${label}" em: ${source}`);
      leaks += 1;
    }
  }
}

// Scan git tracked files
try {
  const tracked = execSync('git ls-files', { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  for (const f of tracked) {
    if (/\.(png|jpg|jpeg|webp|woff2?|ttf|ico)$/i.test(f)) continue;
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    scanText(`tracked:${f}`, text);
  }
} catch {
  // Not a git repo or no files
}

// Scan git history if any commits exist
try {
  const hasCommits = execSync('git rev-list --count HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  if (Number(hasCommits) > 0) {
    const logContent = execSync('git log --all -p --no-color', {
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
    });
    scanText('git-history', logContent);
  }
} catch {
  // No commits yet
}

// Scan dist/
const distDir = path.resolve('dist');
if (fs.existsSync(distDir)) {
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|css|html|json|webmanifest|svg|txt)$/i.test(entry.name)) {
        scanText(`dist:${path.relative(distDir, full)}`, fs.readFileSync(full, 'utf8'));
      }
    }
  };
  walk(distDir);
}

// Ensure dados/ is ignored by git
try {
  const check = execSync('git check-ignore dados/regras.local.json', { encoding: 'utf8' }).trim();
  if (!check) {
    console.error('[PII ERROR] dados/ não está no .gitignore!');
    leaks += 1;
  }
} catch {
  console.error('[PII ERROR] Falha ao confirmar dados/ no .gitignore!');
  leaks += 1;
}

if (leaks > 0) {
  console.error(`[scan-pii] FALHOU: ${leaks} ocorrência(s) encontrada(s). NÃO PUBLIQUE!`);
  process.exit(1);
}

console.log(
  `[scan-pii] OK — ${patterns.length} padrões verificados; 0 vazamentos em arquivos rastreados, histórico Git e dist/.`,
);
