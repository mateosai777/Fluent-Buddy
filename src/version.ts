/**
 * SINGLE SOURCE OF TRUTH FOR FLUENT BUDDY VERSIONING
 * Changing APP_VERSION, APP_BUILD_NUMBER, or APP_BUILD_LABEL here automatically
 * propagates across the entire UI (Settings, OTA Card, APK Installer Card),
 * backend OTA server, AndroidManifest.xml, twa-manifest.json, MainActivity.java,
 * and public/ota-manifest.json + dist/ota-manifest.json on every build.
 */
export const APP_VERSION = '3.24.2';
export const APP_BUILD_NUMBER = 3860;
export const APP_BUILD_LABEL = '071226-1046';
