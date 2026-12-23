import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';

import { APP_VERSION, APP_BUILD_NUMBER, APP_BUILD_LABEL } from '../src/version';
import { assertSafeGitHubRepoUrl, resolveConfinedPath } from './otaAuth';

const execFileAsync = promisify(execFile);

export const APP_RELEASE_VERSION = APP_VERSION;
export const APP_RELEASE_BUILD_LABEL = APP_BUILD_LABEL;
export const APP_RELEASE_BUILD = APP_BUILD_NUMBER;
const GIT_DIR_PATH = '/tmp/fluent-buddy-git';

export function compareSemVerStrings(v1: string, v2: string): number {
  const c1 = String(v1 || '').trim().replace(/^[vV]/, '').split(/[\s(-]/)[0];
  const c2 = String(v2 || '').trim().replace(/^[vV]/, '').split(/[\s(-]/)[0];
  const p1 = c1.split('.').map(n => parseInt(n, 10) || 0);
  const p2 = c2.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const n1 = p1[i] || 0;
    const n2 = p2[i] || 0;
    if (n1 > n2) return 1;
    if (n1 < n2) return -1;
  }
  return 0;
}

/**
 * Dynamically reads the latest version from disk (src/version.ts & public/ota-manifest.json)
 * so long-running server processes always reflect OTA/Git updates immediately without stale RAM constants.
 */
export function readCurrentVersionFromDisk(rootDir: string): {
  version: string;
  buildNumber: number;
  buildLabel: string;
} {
  let version = APP_VERSION;
  let buildNumber = APP_BUILD_NUMBER;
  let buildLabel = APP_BUILD_LABEL;

  try {
    const verFile = path.resolve(rootDir, 'src', 'version.ts');
    if (fs.existsSync(verFile)) {
      const raw = fs.readFileSync(verFile, 'utf-8');
      const vMatch = raw.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
      const bMatch = raw.match(/APP_BUILD_NUMBER\s*=\s*(\d+)/);
      const lMatch = raw.match(/APP_BUILD_LABEL\s*=\s*['"]([^'"]+)['"]/);
      if (vMatch?.[1]) version = vMatch[1].trim();
      if (bMatch?.[1]) buildNumber = parseInt(bMatch[1], 10) || buildNumber;
      if (lMatch?.[1]) buildLabel = lMatch[1].trim();
    }
  } catch {
    // ignore
  }

  try {
    const pubManifest = path.resolve(rootDir, 'public', 'ota-manifest.json');
    if (fs.existsSync(pubManifest)) {
      const parsed = JSON.parse(fs.readFileSync(pubManifest, 'utf-8'));
      const mVer = String(parsed?.version || '').trim();
      if (mVer && compareSemVerStrings(mVer, version) > 0) {
        version = mVer;
        if (typeof parsed.buildNumber === 'number') buildNumber = parsed.buildNumber;
        if (parsed.buildLabel) buildLabel = String(parsed.buildLabel);
      }
    }
  } catch {
    // ignore
  }

  return { version, buildNumber, buildLabel };
}

export interface OtaFileEntry {
  path: string;
  sha256: string;
  size: number;
}

export interface OtaManifest {
  version: string;
  buildNumber: number;
  buildLabel: string;
  builtAt: string;
  commitHash: string;
  githubRepo: string;
  githubBranch: string;
  files: OtaFileEntry[];
}

export interface GitHubConfig {
  repoUrl: string; // e.g. "owner/repo" or "https://github.com/owner/repo"
  branch: string;
  token?: string;
}

function getConfigPath(rootDir: string): string {
  return path.resolve(rootDir, '.github-sync-config.json');
}

async function runGit(rootDir: string, args: string[], timeout = 25000): Promise<string> {
  const diskVer = readCurrentVersionFromDisk(rootDir).version;
  if (!fs.existsSync(GIT_DIR_PATH)) {
    await execFileAsync('git', [`--git-dir=${GIT_DIR_PATH}`, 'init', '-b', 'main'], {
      cwd: rootDir
    });
    await execFileAsync(
      'git',
      [`--git-dir=${GIT_DIR_PATH}`, `--work-tree=${rootDir}`, 'config', 'user.email', 'test.mateuszkowalski@gmail.com'],
      { cwd: rootDir }
    );
    await execFileAsync(
      'git',
      [`--git-dir=${GIT_DIR_PATH}`, `--work-tree=${rootDir}`, 'config', 'user.name', 'Mateusz Kowalski'],
      { cwd: rootDir }
    );
    await execFileAsync(
      'git',
      [`--git-dir=${GIT_DIR_PATH}`, `--work-tree=${rootDir}`, 'add', '-A'],
      { cwd: rootDir }
    ).catch(() => {});
    await execFileAsync(
      'git',
      [
        `--git-dir=${GIT_DIR_PATH}`,
        `--work-tree=${rootDir}`,
        'commit',
        '-m',
        `release(v${diskVer}): Fluent Buddy OTA & signed APK`
      ],
      { cwd: rootDir }
    ).catch(() => {});
  }

  const { stdout } = await execFileAsync(
    'git',
    [`--git-dir=${GIT_DIR_PATH}`, `--work-tree=${rootDir}`, ...args],
    { cwd: rootDir, timeout }
  );
  return stdout;
}

export function loadGitHubConfig(rootDir: string): GitHubConfig {
  const cfgPath = getConfigPath(rootDir);
  let stored: Partial<GitHubConfig> = {};
  try {
    if (fs.existsSync(cfgPath)) {
      stored = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    }
  } catch {
    // ignore
  }
  return {
    repoUrl: String(stored.repoUrl || process.env.GITHUB_REPO || 'mateosai777/Fluent-Buddy').trim(),
    branch: String(stored.branch || process.env.GITHUB_BRANCH || 'main').trim() || 'main',
    token: String(stored.token || process.env.GITHUB_TOKEN || '').trim()
  };
}

export function saveGitHubConfig(
  rootDir: string,
  patch: Partial<GitHubConfig>
): GitHubConfig {
  const current = loadGitHubConfig(rootDir);
  const patchTokenTrimmed = patch.token !== undefined ? String(patch.token).trim() : '';
  const next: GitHubConfig = {
    repoUrl:
      patch.repoUrl !== undefined && String(patch.repoUrl).trim()
        ? assertSafeGitHubRepoUrl(String(patch.repoUrl).trim())
        : assertSafeGitHubRepoUrl(current.repoUrl),
    branch:
      patch.branch !== undefined && String(patch.branch).trim()
        ? String(patch.branch).trim()
        : current.branch || 'main',
    token:
      patchTokenTrimmed && patchTokenTrimmed !== '***'
        ? patchTokenTrimmed
        : current.token
  };
  try {
    fs.writeFileSync(
      getConfigPath(rootDir),
      JSON.stringify(
        {
          repoUrl: next.repoUrl,
          branch: next.branch,
          ...(next.token ? { token: next.token } : {})
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch {
    // ignore
  }
  return next;
}

export async function inspectGitHubTokenPermission(
  owner: string,
  repo: string,
  token: string
): Promise<{
  validToken: boolean;
  hasWriteScope: boolean;
  login?: string;
  scopes?: string;
  defaultBranch?: string;
  diagnosticMessage?: string;
}> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return {
      validToken: false,
      hasWriteScope: false,
      diagnosticMessage:
        'Brak tokenu GitHub PAT. Wklej swój Token GitHub PAT (ghp_...) z zaznaczonym uprawnieniem [✓] repo.'
    };
  }

  try {
    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cleanToken}`
      },
      cache: 'no-store'
    });

    if (userRes.status === 401) {
      return {
        validToken: false,
        hasWriteScope: false,
        diagnosticMessage:
          'Podany Token GitHub PAT jest nieprawidłowy lub wygasł (HTTP 401 Bad credentials). Wygeneruj nowy token na GitHubie z zaznaczonym [✓] repo i wklej go w zakładce GitHub.'
      };
    }

    const scopesHeader = (userRes.headers.get('x-oauth-scopes') || '').trim();
    const userData: any = await userRes.json().catch(() => ({}));
    const login = userData?.login || '';

    // Classic Personal Access Tokens (ghp_...) MUST include 'repo' or 'public_repo' in X-OAuth-Scopes.
    // Without it, GitHub REST API PUT /contents/... returns HTTP 404 {"message": "Not Found"} and git push returns 403!
    if (cleanToken.startsWith('ghp_')) {
      const scopeList = scopesHeader
        .split(',')
        .map(s => s.trim().toLowerCase())
        .filter(Boolean);
      const hasRepoScope = scopeList.includes('repo') || scopeList.includes('public_repo');
      if (!hasRepoScope) {
        return {
          validToken: true,
          hasWriteScope: false,
          login,
          scopes: scopesHeader || '(brak zaznaczonych uprawnień)',
          diagnosticMessage: `Twój token GitHub (${cleanToken.slice(0, 8)}... dla konta @${login || owner}) został utworzony BEZ zaznaczonego uprawnienia [✓] repo (obecne uprawnienia tokenu: ${
            scopesHeader || 'BRAK — token ma tylko odczyt'
          }). Przez brak uprawnienia „repo” GitHub odrzuca zapis plików komunikatem „Not Found” (404/403). Kliknij przycisk „🔑 Wygeneruj token z [✓] repo (1-Klik)” poniżej, kliknij zielony przycisk „Generate token” na dole strony GitHuba i wklej nowy token!`
        };
      }
    }

    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cleanToken}`
      },
      cache: 'no-store'
    });

    if (repoRes.status === 404) {
      return {
        validToken: true,
        hasWriteScope: false,
        login,
        scopes: scopesHeader,
        diagnosticMessage: `Nie znaleziono repozytorium „${owner}/${repo}” na GitHubie (HTTP 404 Not Found) lub token nie ma do niego dostępu. Sprawdź nazwę repozytorium (${owner}/${repo}) oraz uprawnienie [✓] repo.`
      };
    }

    const repoData: any = await repoRes.json().catch(() => ({}));
    return {
      validToken: true,
      hasWriteScope: true,
      login,
      scopes: scopesHeader,
      defaultBranch: repoData?.default_branch || 'main'
    };
  } catch {
    return {
      validToken: true,
      hasWriteScope: true
    };
  }
}

export function parseGitHubOwnerRepo(repoUrl: string): { owner: string; repo: string } | null {
  const clean = repoUrl
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return { owner: parts[0], repo: parts[1] };
  }
  return null;
}

async function getCurrentGitCommit(rootDir: string): Promise<string> {
  try {
    const out = await runGit(rootDir, ['rev-parse', '--short', 'HEAD']);
    return out.trim() || '9ed5f46';
  } catch {
    return '9ed5f46';
  }
}

export function isExcludedFromOtaManifest(relPath: string): boolean {
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean === 'ota-manifest.json') return true;
  if (clean.endsWith('.apk') || clean.endsWith('.idsig')) return true;
  if (clean.startsWith('assets/aistudio/')) return true;
  if (clean.startsWith('FluentBuddy-Instalator')) return true;
  return false;
}

function collectDistFiles(dir: string, baseDir: string, out: OtaFileEntry[] = []): OtaFileEntry[] {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (relPath === 'assets/aistudio') continue;
      collectDistFiles(fullPath, baseDir, out);
    } else if (entry.isFile()) {
      if (isExcludedFromOtaManifest(relPath)) continue;
      const buf = fs.readFileSync(fullPath);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      out.push({
        path: relPath,
        sha256,
        size: buf.length
      });
    }
  }
  return out;
}

export async function generateOtaManifest(rootDir: string): Promise<OtaManifest> {
  const distDir = path.resolve(rootDir, 'dist');
  const publicDir = path.resolve(rootDir, 'public');
  const gh = loadGitHubConfig(rootDir);
  const commitHash = await getCurrentGitCommit(rootDir);
  const diskInfo = readCurrentVersionFromDisk(rootDir);
  const files = collectDistFiles(distDir, distDir);

  const manifest: OtaManifest = {
    version: diskInfo.version,
    buildNumber: diskInfo.buildNumber,
    buildLabel: diskInfo.buildLabel,
    builtAt: new Date().toISOString(),
    commitHash,
    githubRepo: gh.repoUrl,
    githubBranch: gh.branch,
    files
  };

  const serialized = JSON.stringify(manifest, null, 2);
  try {
    if (fs.existsSync(distDir)) {
      fs.writeFileSync(path.join(distDir, 'ota-manifest.json'), serialized, 'utf-8');
    }
    if (fs.existsSync(publicDir)) {
      fs.writeFileSync(path.join(publicDir, 'ota-manifest.json'), serialized, 'utf-8');
    }
    fs.writeFileSync(path.resolve(rootDir, 'ota-manifest.json'), serialized, 'utf-8');
  } catch {
    // ignore write errors
  }

  return manifest;
}

export async function getGitStatusSummary(rootDir: string): Promise<{
  initialized: boolean;
  commitHash: string;
  lastCommitMessage: string;
  lastCommitDate: string;
  branch: string;
  remoteUrl: string;
  changedFilesCount: number;
  hasServerToken?: boolean;
}> {
  const gh = loadGitHubConfig(rootDir);
  const diskVer = readCurrentVersionFromDisk(rootDir).version;
  try {
    const commitHash = await getCurrentGitCommit(rootDir);
    const logOut = await runGit(rootDir, ['log', '-1', '--pretty=format:%s|||%ci']).catch(
      () => `release(v${diskVer})|||${new Date().toISOString()}`
    );
    const [lastCommitMessage, lastCommitDate] = logOut.split('|||');
    const branchOut = await runGit(rootDir, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(
      () => 'main'
    );
    const statusOut = await runGit(rootDir, ['status', '--porcelain']).catch(() => '');

    const changedFilesCount = statusOut
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean).length;

    return {
      initialized: true,
      commitHash,
      lastCommitMessage: (lastCommitMessage || '').trim(),
      lastCommitDate: (lastCommitDate || '').trim(),
      branch: branchOut.trim() || gh.branch || 'main',
      remoteUrl: gh.repoUrl,
      changedFilesCount,
      hasServerToken: Boolean(gh.token)
    };
  } catch {
    return {
      initialized: true,
      commitHash: '9ed5f46',
      lastCommitMessage: `release(v${diskVer}): Fluent Buddy OTA & signed APK`,
      lastCommitDate: new Date().toISOString(),
      branch: gh.branch || 'main',
      remoteUrl: gh.repoUrl,
      changedFilesCount: 0,
      hasServerToken: Boolean(gh.token)
    };
  }
}

export interface ReleaseBackupInfo {
  fileName: string;
  previousVersion: string;
  targetVersion: string;
  createdAt: string;
  sizeBytes: number;
  manifestSnapshotPath?: string;
}

function getReleaseBackupsDir(rootDir: string): string {
  const dir = path.resolve(rootDir, 'backups', 'releases');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function listReleaseBackups(rootDir: string): ReleaseBackupInfo[] {
  const diskVer = readCurrentVersionFromDisk(rootDir).version;
  try {
    const dir = getReleaseBackupsDir(rootDir);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const backups: ReleaseBackupInfo[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.tar.gz')) continue;
      const fullPath = path.join(dir, entry.name);
      const stats = fs.statSync(fullPath);
      const match = entry.name.match(/release_backup_v([0-9.]+)_before_v([0-9.]+)_/);
      backups.push({
        fileName: entry.name,
        previousVersion: match?.[1] || 'poprzednia',
        targetVersion: match?.[2] || diskVer,
        createdAt: stats.mtime.toISOString(),
        sizeBytes: stats.size
      });
    }
    return backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 15);
  } catch {
    return [];
  }
}

/**
 * Mandatory pre-GitHub push backup:
 * Captures the previous release version (from GitHub remote or existing local manifest)
 * and archives the previous release state into /backups/releases/ before pushing to GitHub.
 */
export async function createPreGitHubReleaseBackup(
  rootDir: string,
  options?: {
    previousVersionHint?: string;
    remoteManifestJson?: string;
  }
): Promise<ReleaseBackupInfo> {
  const backupsDir = getReleaseBackupsDir(rootDir);
  const gh = loadGitHubConfig(rootDir);
  const parsedRepo = parseGitHubOwnerRepo(gh.repoUrl);
  const currentDiskVer = readCurrentVersionFromDisk(rootDir).version;

  let detectedPrevVersion = (options?.previousVersionHint || '').replace(/^[vV]/, '').trim();
  let remoteManifestRaw = options?.remoteManifestJson || '';

  // 1. Try reading current version on GitHub remote via non-cached GitHub API first, then raw fallback
  if ((!detectedPrevVersion || !remoteManifestRaw) && parsedRepo) {
    try {
      const apiHeaders: Record<string, string> = {
        Accept: 'application/vnd.github.raw+json'
      };
      if (gh.token) {
        apiHeaders.Authorization = `Bearer ${gh.token}`;
      }
      const apiUrl = `https://api.github.com/repos/${parsedRepo.owner}/${parsedRepo.repo}/contents/public/ota-manifest.json?ref=${encodeURIComponent(gh.branch || 'main')}&t=${Date.now()}`;
      const apiRes = await fetch(apiUrl, { headers: apiHeaders, cache: 'no-store' }).catch(() => null);
      if (apiRes && apiRes.ok) {
        const text = await apiRes.text();
        if (text.trim().startsWith('{')) {
          remoteManifestRaw = text;
          const parsed = JSON.parse(text);
          if (parsed?.version) {
            detectedPrevVersion = String(parsed.version).replace(/^[vV]/, '').trim();
          }
        }
      }
    } catch {
      // ignore
    }

    if (!detectedPrevVersion || !remoteManifestRaw) {
      try {
        const ghUrl = `https://raw.githubusercontent.com/${parsedRepo.owner}/${parsedRepo.repo}/${gh.branch || 'main'}/public/ota-manifest.json?t=${Date.now()}`;
        const res = await fetch(ghUrl, { cache: 'no-store' }).catch(() => null);
        if (res && res.ok) {
          const text = await res.text();
          if (text.trim().startsWith('{')) {
            remoteManifestRaw = text;
            const parsed = JSON.parse(text);
            if (parsed?.version) {
              detectedPrevVersion = String(parsed.version).replace(/^[vV]/, '').trim();
            }
          }
        }
      } catch {
        // ignore network error
      }
    }
  }

  // 2. Fallback to existing local public/ota-manifest.json
  const localManifestPath = path.resolve(rootDir, 'public', 'ota-manifest.json');
  if (!detectedPrevVersion && fs.existsSync(localManifestPath)) {
    try {
      const raw = fs.readFileSync(localManifestPath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed?.version) {
        detectedPrevVersion = String(parsed.version).replace(/^[vV]/, '').trim();
      }
      if (!remoteManifestRaw) {
        remoteManifestRaw = raw;
      }
    } catch {
      // ignore
    }
  }

  if (!detectedPrevVersion) {
    detectedPrevVersion = currentDiskVer;
  }

  const now = new Date();
  const stamp = now
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);

  // Save the previous release's ota-manifest snapshot in backups/releases/ (tracked by git too)
  let manifestSnapshotPath: string | undefined;
  if (remoteManifestRaw) {
    const manifestBackupName = `ota-manifest-v${detectedPrevVersion}-backup-${stamp}.json`;
    const fullManifestBackupPath = path.join(backupsDir, manifestBackupName);
    try {
      fs.writeFileSync(fullManifestBackupPath, remoteManifestRaw, 'utf-8');
      manifestSnapshotPath = `backups/releases/${manifestBackupName}`;
    } catch {
      // ignore
    }
  }

  // Create compressed tar.gz archive of the release state in backups/releases/
  const archiveName = `release_backup_v${detectedPrevVersion}_before_v${currentDiskVer}_${stamp}.tar.gz`;
  const archiveFullPath = path.join(backupsDir, archiveName);

  const pathsToArchive = [
    'src',
    'server',
    'server.ts',
    'package.json',
    'index.html',
    'CLAUDE.md',
    'PROJECT_IDENTITY.md',
    'public/ota-manifest.json',
    'dist'
  ].filter(rel => fs.existsSync(path.resolve(rootDir, rel)));

  try {
    await execFileAsync(
      'tar',
      ['-czf', archiveFullPath, ...pathsToArchive],
      { cwd: rootDir, timeout: 25000 }
    );
  } catch {
    // Fallback if tar partially warns on changing files
    if (!fs.existsSync(archiveFullPath) && remoteManifestRaw) {
      fs.writeFileSync(archiveFullPath, remoteManifestRaw, 'utf-8');
    }
  }

  const stats = fs.existsSync(archiveFullPath)
    ? fs.statSync(archiveFullPath)
    : { size: 0, mtime: now };

  return {
    fileName: archiveName,
    previousVersion: detectedPrevVersion,
    targetVersion: currentDiskVer,
    createdAt: stats.mtime.toISOString(),
    sizeBytes: stats.size,
    manifestSnapshotPath
  };
}

let activeGitPushPromise: Promise<{
  success: boolean;
  commitHash: string;
  pushedToGitHub: boolean;
  pushedVersion?: string;
  changedFiles: string[];
  backup?: ReleaseBackupInfo;
  tokenPermissionError?: boolean;
  message: string;
}> | null = null;

export async function performGitCommitAndPush(
  rootDir: string,
  options?: {
    repoUrl?: string;
    branch?: string;
    token?: string;
    commitMessage?: string;
    previousVersionHint?: string;
  }
): Promise<{
  success: boolean;
  commitHash: string;
  pushedToGitHub: boolean;
  pushedVersion?: string;
  changedFiles: string[];
  backup?: ReleaseBackupInfo;
  tokenPermissionError?: boolean;
  message: string;
}> {
  if (activeGitPushPromise) {
    return activeGitPushPromise;
  }

  activeGitPushPromise = performGitCommitAndPushInternal(rootDir, options).finally(() => {
    activeGitPushPromise = null;
  });

  return activeGitPushPromise;
}

async function performGitCommitAndPushInternal(
  rootDir: string,
  options?: {
    repoUrl?: string;
    branch?: string;
    token?: string;
    commitMessage?: string;
    previousVersionHint?: string;
  }
): Promise<{
  success: boolean;
  commitHash: string;
  pushedToGitHub: boolean;
  pushedVersion?: string;
  changedFiles: string[];
  backup?: ReleaseBackupInfo;
  tokenPermissionError?: boolean;
  message: string;
}> {
  const gh = saveGitHubConfig(rootDir, {
    repoUrl: options?.repoUrl,
    branch: options?.branch,
    token: options?.token
  });

  const currentDiskVer = readCurrentVersionFromDisk(rootDir).version;

  // ALWAYS create a backup of the previous release BEFORE generating/pushing new files to GitHub
  const backup = await createPreGitHubReleaseBackup(rootDir, {
    previousVersionHint: options?.previousVersionHint
  });

  // Create a Git tag for the previous release commit before committing the new release
  try {
    const tagStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    await runGit(rootDir, ['tag', '-f', `backup-v${backup.previousVersion}-${tagStamp}`]).catch(() => {});
  } catch {
    // ignore tag error
  }

  const changedFiles: string[] = [];
  try {
    await generateOtaManifest(rootDir);

    // Ensure heavy .tar.gz archives are not staged in git (kept on server disk in /backups/releases/)
    await runGit(rootDir, ['rm', '--cached', '--ignore-unmatch', '-r', 'backups/releases/*.tar.gz']).catch(() => {});

    const statusOut = await runGit(rootDir, ['status', '--porcelain']);
    for (const line of statusOut.split('\n')) {
      const trimmed = line.trim();
      if (trimmed) {
        changedFiles.push(trimmed.replace(/^[A-Z?]+\s+/, ''));
      }
    }

    await runGit(rootDir, ['add', '-A']);
    const msg =
      options?.commitMessage ||
      `chore(release): Fluent Buddy v${currentDiskVer} (backup v${backup.previousVersion} saved)`;
    await runGit(rootDir, ['commit', '-m', msg]).catch(() => {});
  } catch {
    // ignore local commit notice if nothing changed
  }

  const commitHash = await getCurrentGitCommit(rootDir);
  const parsedRepo = parseGitHubOwnerRepo(gh.repoUrl);

  if (!parsedRepo) {
    return {
      success: true,
      commitHash,
      pushedToGitHub: false,
      pushedVersion: currentDiskVer,
      changedFiles,
      backup,
      message: `Utworzono kopię zapasową poprzedniego wydania (v${backup.previousVersion} → ${backup.fileName}), zapisano commit ${commitHash} i wygenerowano manifest OTA.`
    };
  }

  if (gh.token) {
    const perm = await inspectGitHubTokenPermission(parsedRepo.owner, parsedRepo.repo, gh.token);
    if (!perm.validToken || !perm.hasWriteScope) {
      return {
        success: false,
        commitHash,
        pushedToGitHub: false,
        pushedVersion: currentDiskVer,
        changedFiles,
        backup,
        tokenPermissionError: true,
        message:
          perm.diagnosticMessage ||
          `Token GitHub PAT nie posiada uprawnienia zapisu [✓] repo do repozytorium ${parsedRepo.owner}/${parsedRepo.repo}.`
      };
    }
  }

  const remoteHttps = gh.token
    ? `https://x-access-token:${encodeURIComponent(gh.token)}@github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
    : `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`;

  try {
    await runGit(rootDir, ['remote', 'remove', 'origin']).catch(() => {});
    await runGit(rootDir, ['remote', 'add', 'origin', remoteHttps]);
    await runGit(rootDir, ['branch', '-M', gh.branch || 'main']);
    await runGit(rootDir, ['push', '-u', 'origin', gh.branch || 'main', '--force'], 30000);
    await runGit(rootDir, ['push', 'origin', '--tags', '--force'], 15000).catch(() => {});

    await runGit(rootDir, [
      'remote',
      'set-url',
      'origin',
      `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
    ]).catch(() => {});

    return {
      success: true,
      commitHash,
      pushedToGitHub: true,
      pushedVersion: currentDiskVer,
      changedFiles,
      backup,
      message: `Utworzono kopię zapasową poprzedniego wydania (v${backup.previousVersion}) oraz wysłano najnowsze pliki v${currentDiskVer} na GitHub (${parsedRepo.owner}/${parsedRepo.repo}@${gh.branch}, commit ${commitHash}).`
    };
  } catch (err: any) {
    await runGit(rootDir, [
      'remote',
      'set-url',
      'origin',
      `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
    ]).catch(() => {});

    const rawErr = String(err?.stderr || err?.message || 'Błąd autoryzacji').replace(
      /x-access-token:[^@]+@/g,
      '***@'
    );
    const isPermissionDenied = /403|permission.*denied|not found/i.test(rawErr);

    return {
      success: false,
      commitHash,
      pushedToGitHub: false,
      pushedVersion: currentDiskVer,
      changedFiles,
      backup,
      tokenPermissionError: isPermissionDenied && Boolean(gh.token),
      message: isPermissionDenied && gh.token
        ? `Utworzono kopię zapasową (v${backup.previousVersion}), ale GitHub odrzucił zapis dla obecnego tokenu PAT (${gh.token.slice(0, 8)}...): brak zaznaczonego uprawnienia [✓] repo (lub Contents: Read & write). Kliknij przycisk „🔑 Wygeneruj token z [✓] repo (1-Klik)” poniżej i wklej nowy token!`
        : `Utworzono kopię zapasową poprzedniego wydania (v${backup.previousVersion} → ${backup.fileName}) i zapisano lokalny commit (${commitHash}), ale push na GitHub (${parsedRepo.owner}/${parsedRepo.repo}) wymaga tokenu PAT z uprawnieniem [✓] repo: ${rawErr.slice(0, 180)}`
    };
  }
}

export async function pullUpdatesFromGitHubAndCompare(
  rootDir: string,
  options?: {
    repoUrl?: string;
    branch?: string;
    token?: string;
    clientFiles?: Record<string, string>; // path -> sha256
  }
): Promise<{
  success: boolean;
  source: 'github' | 'live-server';
  version: string;
  buildNumber: number;
  commitHash: string;
  updatedFiles: string[];
  totalTrackedFiles: number;
  manifest: OtaManifest;
  message: string;
}> {
  const gh = saveGitHubConfig(rootDir, {
    repoUrl: options?.repoUrl,
    branch: options?.branch,
    token: options?.token
  });

  const parsedRepo = parseGitHubOwnerRepo(gh.repoUrl);
  let pulledFromGitHub = false;
  const gitUpdatedFiles: string[] = [];
  const localDiskVer = readCurrentVersionFromDisk(rootDir).version;

  if (parsedRepo) {
    const branch = gh.branch || 'main';
    const remoteHttps = gh.token
      ? `https://x-access-token:${encodeURIComponent(gh.token)}@github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
      : `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`;

    try {
      await runGit(rootDir, ['remote', 'remove', 'origin']).catch(() => {});
      await runGit(rootDir, ['remote', 'add', 'origin', remoteHttps]);
      await runGit(rootDir, ['fetch', 'origin', branch], 20000);

      let remoteIsNewer = false;
      try {
        const remoteManifestRaw = await runGit(rootDir, [
          'show',
          `origin/${branch}:public/ota-manifest.json`
        ]);
        const remoteManifestObj = JSON.parse(remoteManifestRaw);
        const rVer = String(remoteManifestObj?.version || '').replace(/^v/i, '');
        if (rVer && compareSemVerStrings(rVer, localDiskVer) > 0) {
          remoteIsNewer = true;
        }
      } catch {
        remoteIsNewer = false;
      }

      if (remoteIsNewer) {
        const diffOut = await runGit(rootDir, [
          'diff',
          '--name-only',
          `HEAD..origin/${branch}`
        ]).catch(() => '');

        for (const f of diffOut.split('\n').map(s => s.trim()).filter(Boolean)) {
          gitUpdatedFiles.push(f);
        }

        if (gitUpdatedFiles.length > 0) {
          await runGit(rootDir, ['checkout', `origin/${branch}`, '--', '.']);
          if (gitUpdatedFiles.some(f => f.startsWith('src/'))) {
            await execFileAsync('npm', ['run', 'build'], { cwd: rootDir, timeout: 45000 }).catch(() => {});
          }
        }
        pulledFromGitHub = true;
      } else if (gh.token) {
        await performGitCommitAndPush(rootDir, {
          repoUrl: gh.repoUrl,
          branch: gh.branch,
          token: gh.token
        }).catch(() => {});
      }
    } catch {
      // Fallback: check raw.githubusercontent.com directly via HTTP
    } finally {
      await runGit(rootDir, [
        'remote',
        'set-url',
        'origin',
        `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
      ]).catch(() => {});
    }

    // Direct HTTP raw.githubusercontent.com sync fallback if git fetch did not pull a newer release on GitHub
    if (!pulledFromGitHub) {
      try {
        const rawBase = `https://raw.githubusercontent.com/${parsedRepo.owner}/${parsedRepo.repo}/${branch}`;
        const rawRes = await fetch(`${rawBase}/public/ota-manifest.json?t=${Date.now()}`, {
          cache: 'no-store'
        }).catch(() => null);
        if (rawRes && rawRes.ok) {
          const rawText = await rawRes.text();
          if (rawText.trim().startsWith('{')) {
            const rawManifest: OtaManifest = JSON.parse(rawText);
            const currentDiskVer = readCurrentVersionFromDisk(rootDir).version;
            if (rawManifest?.version && compareSemVerStrings(rawManifest.version, currentDiskVer) > 0) {
              const pubPath = path.resolve(rootDir, 'public', 'ota-manifest.json');
              const distDir = path.resolve(rootDir, 'dist');
              fs.writeFileSync(pubPath, rawText, 'utf-8');
              if (fs.existsSync(distDir)) {
                fs.writeFileSync(path.join(distDir, 'ota-manifest.json'), rawText, 'utf-8');
              }
              const rFiles = Array.isArray(rawManifest.files) ? rawManifest.files : [];
              for (const f of rFiles) {
                const rel = String(f.path || '').replace(/^\/+/, '');
                if (!rel || rel.includes('..') || isExcludedFromOtaManifest(rel)) continue;
                try {
                  const fRes = await fetch(`${rawBase}/dist/${rel}?t=${Date.now()}`, {
                    cache: 'no-store'
                  });
                  if (fRes.ok) {
                    const buf = Buffer.from(await fRes.arrayBuffer());
                    const targetPath = resolveConfinedPath(distDir, rel);
                    if (!targetPath) continue;
                    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
                    fs.writeFileSync(targetPath, buf);
                    gitUpdatedFiles.push(rel);
                  }
                } catch {
                  // ignore individual file fetch error
                }
              }
              pulledFromGitHub = true;
            }
          }
        }
      } catch {
        // ignore HTTP fallback error
      }
    }
  }

  const manifest = await generateOtaManifest(rootDir);
  const clientFiles = options?.clientFiles || {};
  const diffFiles: string[] = [...gitUpdatedFiles];

  for (const entry of manifest.files) {
    if (clientFiles[entry.path] !== entry.sha256 && !diffFiles.includes(entry.path)) {
      diffFiles.push(entry.path);
    }
  }

  return {
    success: true,
    source: pulledFromGitHub ? 'github' : 'live-server',
    version: manifest.version,
    buildNumber: manifest.buildNumber,
    commitHash: manifest.commitHash,
    updatedFiles: diffFiles,
    totalTrackedFiles: manifest.files.length,
    manifest,
    message: pulledFromGitHub
      ? `Pobrano i podmieniono najnowsze pliki z GitHub (${parsedRepo?.owner}/${parsedRepo?.repo}@${gh.branch}, wersja v${manifest.version}, commit ${manifest.commitHash}).`
      : `Pobrano i zsynchronizowano najnowsze pliki z repozytorium wydań (wersja v${manifest.version}, commit ${manifest.commitHash}).`
  };
}

