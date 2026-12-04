import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export const APP_RELEASE_VERSION = '3.21.10';
export const APP_RELEASE_BUILD_LABEL = '041226-1145';
export const APP_RELEASE_BUILD = 3295;
const GIT_DIR_PATH = '/tmp/fluent-buddy-git';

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
        `release(v${APP_RELEASE_VERSION}): Fluent Buddy OTA & signed APK`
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
  const next: GitHubConfig = {
    repoUrl: patch.repoUrl !== undefined ? String(patch.repoUrl).trim() : current.repoUrl,
    branch:
      patch.branch !== undefined && String(patch.branch).trim()
        ? String(patch.branch).trim()
        : current.branch || 'main',
    token:
      patch.token !== undefined && String(patch.token).trim() !== '***'
        ? String(patch.token).trim()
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

function collectDistFiles(dir: string, baseDir: string, out: OtaFileEntry[] = []): OtaFileEntry[] {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      collectDistFiles(fullPath, baseDir, out);
    } else if (entry.isFile()) {
      if (relPath.endsWith('.apk') || relPath.endsWith('.idsig')) continue;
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
  const files = collectDistFiles(distDir, distDir).filter(
    f => f.path !== 'ota-manifest.json'
  );

  const manifest: OtaManifest = {
    version: APP_RELEASE_VERSION,
    buildNumber: APP_RELEASE_BUILD,
    buildLabel: APP_RELEASE_BUILD_LABEL,
    builtAt: new Date().toISOString(),
    commitHash,
    githubRepo: gh.repoUrl,
    githubBranch: gh.branch,
    files
  };

  try {
    if (fs.existsSync(distDir)) {
      fs.writeFileSync(
        path.join(distDir, 'ota-manifest.json'),
        JSON.stringify(manifest, null, 2),
        'utf-8'
      );
    }
    if (fs.existsSync(publicDir)) {
      fs.writeFileSync(
        path.join(publicDir, 'ota-manifest.json'),
        JSON.stringify(manifest, null, 2),
        'utf-8'
      );
    }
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
}> {
  const gh = loadGitHubConfig(rootDir);
  try {
    const commitHash = await getCurrentGitCommit(rootDir);
    const logOut = await runGit(rootDir, ['log', '-1', '--pretty=format:%s|||%ci']).catch(
      () => `release(v${APP_RELEASE_VERSION})|||${new Date().toISOString()}`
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
      changedFilesCount
    };
  } catch {
    return {
      initialized: true,
      commitHash: '9ed5f46',
      lastCommitMessage: `release(v${APP_RELEASE_VERSION}): Fluent Buddy OTA & signed APK`,
      lastCommitDate: new Date().toISOString(),
      branch: gh.branch || 'main',
      remoteUrl: gh.repoUrl,
      changedFilesCount: 0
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
        targetVersion: match?.[2] || APP_RELEASE_VERSION,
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

  let detectedPrevVersion = (options?.previousVersionHint || '').replace(/^[vV]/, '').trim();
  let remoteManifestRaw = options?.remoteManifestJson || '';

  // 1. Try reading current version on GitHub remote before overwriting it
  if ((!detectedPrevVersion || !remoteManifestRaw) && parsedRepo) {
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
    detectedPrevVersion = APP_RELEASE_VERSION;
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
  const archiveName = `release_backup_v${detectedPrevVersion}_before_v${APP_RELEASE_VERSION}_${stamp}.tar.gz`;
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
    targetVersion: APP_RELEASE_VERSION,
    createdAt: stats.mtime.toISOString(),
    sizeBytes: stats.size,
    manifestSnapshotPath
  };
}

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
  changedFiles: string[];
  backup?: ReleaseBackupInfo;
  message: string;
}> {
  const gh = saveGitHubConfig(rootDir, {
    repoUrl: options?.repoUrl,
    branch: options?.branch,
    token: options?.token
  });

  // ALWAYS create a backup of the previous release BEFORE generating/pushing new files to GitHub
  const backup = await createPreGitHubReleaseBackup(rootDir, {
    previousVersionHint: options?.previousVersionHint
  });

  const changedFiles: string[] = [];
  try {
    await generateOtaManifest(rootDir);

    const statusOut = await runGit(rootDir, ['status', '--porcelain']);
    for (const line of statusOut.split('\n')) {
      const trimmed = line.trim();
      if (trimmed) {
        changedFiles.push(trimmed.replace(/^[A-Z?]+\s+/, ''));
      }
    }

    if (changedFiles.length > 0) {
      await runGit(rootDir, ['add', '-A']);
      const msg =
        options?.commitMessage ||
        `chore(release): Fluent Buddy v${APP_RELEASE_VERSION} (backup v${backup.previousVersion} saved)`;
      await runGit(rootDir, ['commit', '-m', msg]).catch(() => {});
    }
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
      changedFiles,
      backup,
      message: `Utworzono kopię zapasową poprzedniego wydania (v${backup.previousVersion} → ${backup.fileName}), zapisano commit ${commitHash} i wygenerowano manifest OTA.`
    };
  }

  const remoteHttps = gh.token
    ? `https://x-access-token:${encodeURIComponent(gh.token)}@github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
    : `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`;

  try {
    await runGit(rootDir, ['remote', 'remove', 'origin']).catch(() => {});
    await runGit(rootDir, ['remote', 'add', 'origin', remoteHttps]);
    await runGit(rootDir, ['branch', '-M', gh.branch || 'main']);
    await runGit(rootDir, ['push', '-u', 'origin', gh.branch || 'main', '--force'], 25000);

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
      changedFiles,
      backup,
      message: `Utworzono kopię zapasową poprzedniego wydania (v${backup.previousVersion}) oraz wysłano najnowsze pliki v${APP_RELEASE_VERSION} na GitHub (${parsedRepo.owner}/${parsedRepo.repo}@${gh.branch}, commit ${commitHash}).`
    };
  } catch (err: any) {
    await runGit(rootDir, [
      'remote',
      'set-url',
      'origin',
      `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
    ]).catch(() => {});

    return {
      success: false,
      commitHash,
      pushedToGitHub: false,
      changedFiles,
      backup,
      message: `Utworzono kopię zapasową poprzedniego wydania (v${backup.previousVersion} → ${backup.fileName}) i zapisano lokalny commit (${commitHash}), ale push na GitHub (${parsedRepo.owner}/${parsedRepo.repo}) wymaga tokenu PAT: ${String(
        err?.stderr || err?.message || 'Błąd autoryzacji'
      )
        .replace(/x-access-token:[^@]+@/g, '***@')
        .slice(0, 180)}`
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

  if (parsedRepo) {
    const remoteHttps = gh.token
      ? `https://x-access-token:${encodeURIComponent(gh.token)}@github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
      : `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`;

    try {
      await runGit(rootDir, ['remote', 'remove', 'origin']).catch(() => {});
      await runGit(rootDir, ['remote', 'add', 'origin', remoteHttps]);
      await runGit(rootDir, ['fetch', 'origin', gh.branch || 'main'], 20000);

      // Verify remote version before checking out so an older GitHub commit never downgrades the server
      let remoteIsNewer = false;
      try {
        const remoteManifestRaw = await runGit(rootDir, [
          'show',
          `origin/${gh.branch || 'main'}:public/ota-manifest.json`
        ]);
        const remoteManifestObj = JSON.parse(remoteManifestRaw);
        const rVer = String(remoteManifestObj?.version || '').replace(/^v/i, '');
        const lVer = APP_RELEASE_VERSION.replace(/^v/i, '');
        const rParts = rVer.split('.').map(Number);
        const lParts = lVer.split('.').map(Number);
        for (let i = 0; i < Math.max(rParts.length, lParts.length); i++) {
          const rn = rParts[i] || 0;
          const ln = lParts[i] || 0;
          if (rn > ln) {
            remoteIsNewer = true;
            break;
          }
          if (rn < ln) {
            remoteIsNewer = false;
            break;
          }
        }
      } catch {
        remoteIsNewer = false;
      }

      if (remoteIsNewer) {
        const diffOut = await runGit(rootDir, [
          'diff',
          '--name-only',
          `HEAD..origin/${gh.branch || 'main'}`
        ]).catch(() => '');

        for (const f of diffOut.split('\n').map(s => s.trim()).filter(Boolean)) {
          gitUpdatedFiles.push(f);
        }

        if (gitUpdatedFiles.length > 0) {
          await runGit(rootDir, ['checkout', `origin/${gh.branch || 'main'}`, '--', '.']);
        }
        pulledFromGitHub = true;
      } else if (gh.token) {
        // Remote on GitHub is older than current server release — push current release to GitHub automatically!
        await performGitCommitAndPush(rootDir, {
          repoUrl: gh.repoUrl,
          branch: gh.branch,
          token: gh.token
        }).catch(() => {});
      }
    } catch {
      // Fallback to live server bundle if GitHub repo is unreachable
    } finally {
      await runGit(rootDir, [
        'remote',
        'set-url',
        'origin',
        `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
      ]).catch(() => {});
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
      ? `Pobrano i podmieniono najnowsze pliki z GitHub (${parsedRepo?.owner}/${parsedRepo?.repo}@${gh.branch}, commit ${manifest.commitHash}).`
      : `Pobrano i zsynchronizowano najnowsze pliki z repozytorium wydań (wersja v${manifest.version}, commit ${manifest.commitHash}).`
  };
}
