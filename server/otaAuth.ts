import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

const AUTH_FILE_NAME = '.ota-admin-auth.json';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h
const MIN_PASSCODE_LENGTH = 8;

interface StoredAuthRecord {
  saltHex: string;
  hashHex: string;
  createdAt: string;
}

interface SessionEntry {
  expiresAt: number;
}

const activeSessions = new Map<string, SessionEntry>();

function getAuthFilePath(rootDir: string): string {
  return path.resolve(rootDir, AUTH_FILE_NAME);
}

function hashPasscode(passcode: string, saltHex?: string): { saltHex: string; hashHex: string } {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(passcode, salt, 64);
  return { saltHex: salt.toString('hex'), hashHex: derived.toString('hex') };
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function readStoredAuth(rootDir: string): StoredAuthRecord | null {
  try {
    const filePath = getAuthFilePath(rootDir);
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (typeof parsed?.saltHex === 'string' && typeof parsed?.hashHex === 'string') {
      return parsed as StoredAuthRecord;
    }
    return null;
  } catch {
    return null;
  }
}

export function getOtaAuthStatus(rootDir: string): {
  configured: boolean;
  source: 'env' | 'file' | 'unset';
} {
  if (readStoredAuth(rootDir)) {
    return { configured: true, source: 'file' };
  }
  if ((process.env.OTA_ADMIN_PASSCODE || '').trim().length > 0) {
    return { configured: true, source: 'env' };
  }
  return { configured: false, source: 'unset' };
}

export function setupInitialOtaPasscode(rootDir: string, rawPasscode: string): {
  ok: boolean;
  token?: string;
  error?: string;
} {
  const status = getOtaAuthStatus(rootDir);
  if (status.configured) {
    return { ok: false, error: 'Hasło administratora aktualizacji jest już ustawione.' };
  }
  const passcode = String(rawPasscode || '').trim();
  if (passcode.length < MIN_PASSCODE_LENGTH) {
    return {
      ok: false,
      error: `Hasło administratora musi mieć co najmniej ${MIN_PASSCODE_LENGTH} znaków.`
    };
  }
  const { saltHex, hashHex } = hashPasscode(passcode);
  const record: StoredAuthRecord = {
    saltHex,
    hashHex,
    createdAt: new Date().toISOString()
  };
  try {
    fs.writeFileSync(getAuthFilePath(rootDir), JSON.stringify(record, null, 2), {
      encoding: 'utf-8',
      mode: 0o600
    });
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Nie udało się zapisać konfiguracji hasła.' };
  }
  return { ok: true, token: issueSessionToken() };
}

export function verifyOtaPasscode(rootDir: string, rawPasscode: string): {
  ok: boolean;
  token?: string;
  error?: string;
} {
  const passcode = String(rawPasscode || '').trim();
  if (!passcode) {
    return { ok: false, error: 'Podaj hasło administratora.' };
  }

  const stored = readStoredAuth(rootDir);
  if (stored) {
    const candidate = hashPasscode(passcode, stored.saltHex);
    if (!safeEqualHex(candidate.hashHex, stored.hashHex)) {
      return { ok: false, error: 'Nieprawidłowe hasło administratora.' };
    }
    return { ok: true, token: issueSessionToken() };
  }

  const envPass = (process.env.OTA_ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    if (!safeEqualText(passcode, envPass)) {
      return { ok: false, error: 'Nieprawidłowe hasło administratora.' };
    }
    return { ok: true, token: issueSessionToken() };
  }

  return { ok: false, error: 'Hasło administratora nie zostało jeszcze skonfigurowane.' };
}

function issueSessionToken(): string {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

export function revokeOtaSessionToken(token: string | undefined): void {
  if (!token) return;
  activeSessions.delete(token);
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [k, v] of activeSessions.entries()) {
    if (v.expiresAt <= now) activeSessions.delete(k);
  }
}

export function extractBearerToken(req: Request): string {
  const raw = String(req.headers.authorization || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return '';
  return raw.slice(7).trim();
}

export function isValidOtaSessionToken(token: string): boolean {
  if (!token) return false;
  pruneExpiredSessions();
  const entry = activeSessions.get(token);
  if (!entry) return false;
  return entry.expiresAt > Date.now();
}

export function requireOtaAdmin(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!isValidOtaSessionToken(token)) {
    return res.status(401).json({
      success: false,
      error: 'Wymagane logowanie administratora aktualizacji (brak lub wygasły token sesji).'
    });
  }
  return next();
}

/**
 * Resolves a relative path inside a base directory and rejects traversal outside the base directory.
 */
export function resolveConfinedPath(baseDir: string, relativePath: string): string | null {
  const normalizedBase = path.resolve(baseDir);
  const cleaned = String(relativePath || '').replace(/^[/\\]+/, '');
  if (!cleaned || cleaned.includes('\0')) return null;
  const resolved = path.resolve(normalizedBase, cleaned);
  if (resolved === normalizedBase || !resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Strictly allows only HTTPS GitHub repository URLs (or short `owner/repo` syntax),
 * preventing arbitrary host fetches or local network access.
 */
export function assertSafeGitHubRepoUrl(rawUrl: string | undefined): string {
  const input = String(rawUrl || '').trim();
  if (!input) {
    return 'mateosai777/Fluent-Buddy';
  }
  const shortMatch = input.match(/^([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})$/);
  if (shortMatch) {
    return `${shortMatch[1]}/${shortMatch[2].replace(/\.git$/i, '')}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('Nieprawidłowy adres repozytorium GitHub. Użyj formatu owner/repo lub https://github.com/owner/repo.');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
    throw new Error('Dozwolone są wyłącznie bezpieczne adresy HTTPS repozytoriów z domeny github.com.');
  }
  if (parsed.username || parsed.password || parsed.port) {
    throw new Error('Adres repozytorium GitHub nie może zawierać poświadczeń ani niestandardowego portu.');
  }
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length !== 2) {
    throw new Error('Podaj dokładną ścieżkę repozytorium GitHub: https://github.com/owner/repo.');
  }
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) {
    throw new Error('Nazwa właściciela lub repozytorium GitHub zawiera niedozwolone znaki.');
  }
  return `${owner}/${repo}`;
}

export function isAllowedOtaOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return true;
  if (origin === 'https://fluentbuddy.local') return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const host = (hostHeader || '').split(':')[0].toLowerCase();
  if (host && parsed.hostname.toLowerCase() === host) return true;
  if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase().endsWith('.run.app')) {
    return true;
  }
  return false;
}
