import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function readSingleVersionSource() {
  const verFile = path.resolve(rootDir, 'src', 'version.ts');
  const raw = fs.readFileSync(verFile, 'utf-8');
  const vMatch = raw.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
  const bMatch = raw.match(/APP_BUILD_NUMBER\s*=\s*(\d+)/);
  const lMatch = raw.match(/APP_BUILD_LABEL\s*=\s*['"]([^'"]+)['"]/);

  const version = vMatch?.[1]?.trim() || '3.21.13';
  const buildNumber = parseInt(bMatch?.[1] || '3500', 10) || 3500;
  const buildLabel = lMatch?.[1]?.trim() || '041226-1345';

  return { version, buildNumber, buildLabel };
}

function isExcludedFromOtaManifest(relPath) {
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean === 'ota-manifest.json') return true;
  if (clean.endsWith('.apk') || clean.endsWith('.idsig')) return true;
  if (clean.startsWith('assets/aistudio/')) return true;
  if (clean.startsWith('FluentBuddy-Instalator')) return true;
  return false;
}

function walkDist(dir, baseDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (relPath === 'assets/aistudio') continue;
      walkDist(fullPath, baseDir, out);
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

function runPreBuildSync() {
  const { version, buildNumber, buildLabel } = readSingleVersionSource();

  // 1. Update twa-manifest.json & public/twa-manifest.json
  for (const rel of ['twa-manifest.json', 'public/twa-manifest.json']) {
    const p = path.resolve(rootDir, rel);
    if (fs.existsSync(p)) {
      try {
        const obj = JSON.parse(fs.readFileSync(p, 'utf-8'));
        obj.appVersionName = version;
        obj.appVersionCode = buildNumber;
        fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf-8');
      } catch {
        // ignore
      }
    }
  }

  // 2. Update android-apk/AndroidManifest.xml
  const androidManifestPath = path.resolve(rootDir, 'android-apk', 'AndroidManifest.xml');
  if (fs.existsSync(androidManifestPath)) {
    let xml = fs.readFileSync(androidManifestPath, 'utf-8');
    xml = xml
      .replace(/android:versionCode="[^"]*"/, `android:versionCode="${buildNumber}"`)
      .replace(/android:versionName="[^"]*"/, `android:versionName="${version}"`);
    fs.writeFileSync(androidManifestPath, xml, 'utf-8');
  }

  // 3. Update MainActivity.java fallback version
  const mainActivityPath = path.resolve(
    rootDir,
    'android-apk',
    'src',
    'app',
    'fluentbuddy',
    's22',
    'MainActivity.java'
  );
  if (fs.existsSync(mainActivityPath)) {
    let java = fs.readFileSync(mainActivityPath, 'utf-8');
    java = java.replace(/return "3\.[0-9]+\.[0-9]+";/, `return "${version}";`);
    fs.writeFileSync(mainActivityPath, java, 'utf-8');
  }

  // 4. Update android-apk/build-apk.sh
  const buildApkShPath = path.resolve(rootDir, 'android-apk', 'build-apk.sh');
  if (fs.existsSync(buildApkShPath)) {
    let sh = fs.readFileSync(buildApkShPath, 'utf-8');
    sh = sh
      .replace(/version:\s*"3\.[0-9]+\.[0-9]+"/g, `version: "${version}"`)
      .replace(/buildNumber:\s*[0-9]+/g, `buildNumber: ${buildNumber}`)
      .replace(/commitHash:\s*`v3\.[0-9]+\.[0-9]+-\$\{buildLabel\}`/g, `commitHash: \`v${version}-\${buildLabel}\``)
      .replace(/before_v3\.[0-9]+\.[0-9]+_/g, `before_v${version}_`);
    fs.writeFileSync(buildApkShPath, sh, 'utf-8');
  }

  // 5. Update CLAUDE.md and PROJECT_IDENTITY.md
  for (const docRel of ['CLAUDE.md', 'PROJECT_IDENTITY.md']) {
    const docPath = path.resolve(rootDir, docRel);
    if (fs.existsSync(docPath)) {
      let doc = fs.readFileSync(docPath, 'utf-8');
      doc = doc
        .replace(/3\.[0-9]+\.[0-9]+ \(build [0-9]+\)/g, `${version} (build ${buildNumber})`)
        .replace(/v3\.[0-9]+\.[0-9]+ \(build [0-9]+\)/g, `v${version} (build ${buildNumber})`);
      fs.writeFileSync(docPath, doc, 'utf-8');
    }
  }
}

function runPostBuildManifestSync() {
  const { version, buildNumber, buildLabel } = readSingleVersionSource();
  const distDir = path.resolve(rootDir, 'dist');
  const publicDir = path.resolve(rootDir, 'public');

  if (!fs.existsSync(distDir)) return;

  // 1. Remove non-app bloat from dist/ before generating ota-manifest.json
  const distAiStudioDir = path.join(distDir, 'assets', 'aistudio');
  if (fs.existsSync(distAiStudioDir)) {
    fs.rmSync(distAiStudioDir, { recursive: true, force: true });
  }
  for (const entry of fs.readdirSync(distDir)) {
    if (entry.endsWith('.idsig') || entry.startsWith('FluentBuddy-Instalator')) {
      fs.rmSync(path.join(distDir, entry), { force: true });
    }
  }

  // 2. Patch dist/registerSW.js so Android APK (fluentbuddy.local) unregisters stale Service Workers
  // instead of serving cached old bundles over ota_www/
  const registerSwPath = path.join(distDir, 'registerSW.js');
  if (fs.existsSync(registerSwPath)) {
    const patchedRegisterSw =
      `if('serviceWorker' in navigator){if(window.location.hostname==='fluentbuddy.local'){navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(r=>r.unregister()));if('caches' in window){caches.keys().then(ks=>ks.forEach(k=>caches.delete(k)));}}else{window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js',{scope:'/'})})}}\n`;
    fs.writeFileSync(registerSwPath, patchedRegisterSw, 'utf-8');
  }

  // 3. Generate SHA-256 ota-manifest.json matching exact compiled dist/ files
  const files = walkDist(distDir, distDir);
  const manifest = {
    version,
    buildNumber,
    buildLabel,
    builtAt: new Date().toISOString(),
    commitHash: `v${version}-${buildLabel}`,
    githubRepo: 'mateosai777/Fluent-Buddy',
    githubBranch: 'main',
    files
  };

  const json = JSON.stringify(manifest, null, 2) + '\n';
  fs.writeFileSync(path.join(distDir, 'ota-manifest.json'), json, 'utf-8');
  if (fs.existsSync(publicDir)) {
    fs.writeFileSync(path.join(publicDir, 'ota-manifest.json'), json, 'utf-8');
  }
  fs.writeFileSync(path.resolve(rootDir, 'ota-manifest.json'), json, 'utf-8');
  console.log(
    `[OTA Manifest Sync] Synced v${version} (build ${buildNumber}, ${buildLabel}) across dist/, public/, and root (${files.length} production files).`
  );
}

const args = process.argv.slice(2);
if (args.includes('--pre')) {
  runPreBuildSync();
} else if (args.includes('--post')) {
  runPostBuildManifestSync();
} else {
  runPreBuildSync();
  runPostBuildManifestSync();
}
