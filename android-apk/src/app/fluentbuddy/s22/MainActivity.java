package app.fluentbuddy.s22;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.KeyEvent;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String APP_HOST = "fluentbuddy.local";
    private static final String APP_BASE_URL = "https://" + APP_HOST + "/";
    private static final int REQ_RECORD_AUDIO = 4001;

    private static volatile MainActivity activeInstance;

    public static MainActivity getActiveInstance() {
        return activeInstance;
    }

    private WebView webView;
    private Handler mainHandler;
    private File otaWwwDir;

    // Native Android TTS
    private TextToSpeech textToSpeech;
    private volatile boolean ttsReady = false;

    // Native Android SpeechRecognizer (STT)
    private SpeechRecognizer speechRecognizer;
    private volatile boolean sttActive = false;
    private volatile boolean sttContinuous = false;
    private volatile boolean sttInterim = true;
    private volatile String sttLang = "en-US";
    private boolean pendingSttStartAfterPermission = false;
    private PermissionRequest pendingWebPermissionRequest = null;

    /**
     * Ensures hardware volume keys always control Media volume (STREAM_MUSIC)
     * rather than In-Call volume (STREAM_VOICE_CALL), even when WebView getUserMedia is active.
     */
    private void enforceMediaAudioMode() {
        try {
            setVolumeControlStream(AudioManager.STREAM_MUSIC);
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                if (am.getMode() != AudioManager.MODE_NORMAL) {
                    am.setMode(AudioManager.MODE_NORMAL);
                }
                if (am.isBluetoothScoOn()) {
                    am.setBluetoothScoOn(false);
                    am.stopBluetoothSco();
                }
            }
        } catch (Exception ignored) {
        }
    }

    public void dispatchCarMediaCommandFromNative(final String command) {
        if (command == null || command.isEmpty()) return;
        evalJs("window.__onAndroidCarMediaCommand && window.__onAndroidCarMediaCommand(" + JSONObject.quote(command) + ");");
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeInstance = this;
        mainHandler = new Handler(Looper.getMainLooper());
        otaWwwDir = new File(getFilesDir(), "ota_www");
        if (!otaWwwDir.exists()) {
            otaWwwDir.mkdirs();
        }

        // Force hardware volume buttons to control Media volume (STREAM_MUSIC)
        enforceMediaAudioMode();

        // Initialize shared Android Auto / Bluetooth AVRCP MediaSession for Audi A4 B9.5 MIB3
        // and immediately claim exclusive USAGE_MEDIA / CONTENT_TYPE_MUSIC audio focus so car FM/DAB radio mutes automatically
        try {
            CarMediaBrowserService.ensureSharedSession(this);
            CarMediaBrowserService.engageExclusiveCarRadioMute(this, true);
        } catch (Exception ignored) {
        }

        // Samsung Galaxy S22 AMOLED Dark System Bars & Lock-Screen Resilience
        Window window = getWindow();
        window.addFlags(
                WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS |
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
        );
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
        }
        int amoledBg = Color.parseColor("#0B0F19");
        window.setStatusBarColor(amoledBg);
        window.setNavigationBarColor(amoledBg);

        initTextToSpeech();
        initWebView(amoledBg);

        String startUrl = resolveLaunchUrl(getIntent());
        webView.loadUrl(startUrl);

        if (getIntent() != null && getIntent().hasExtra("car_media_command")) {
            final String initCmd = getIntent().getStringExtra("car_media_command");
            mainHandler.postDelayed(() -> dispatchCarMediaCommandFromNative(initCmd), 1200);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        activeInstance = this;
        enforceMediaAudioMode();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
        try {
            CarMediaBrowserService.engageExclusiveCarRadioMute(this, true);
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Keep WebView JS timers and audio running even when the user presses the power button to lock the screen!
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
            enforceMediaAudioMode();
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                try {
                    AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                    if (am != null) {
                        int direction = (keyCode == KeyEvent.KEYCODE_VOLUME_UP)
                                ? AudioManager.ADJUST_RAISE
                                : AudioManager.ADJUST_LOWER;
                        am.adjustStreamVolume(
                                AudioManager.STREAM_MUSIC,
                                direction,
                                AudioManager.FLAG_SHOW_UI
                        );
                        return true;
                    }
                } catch (Exception ignored) {
                }
            } else if (event.getAction() == KeyEvent.ACTION_UP) {
                return true;
            }
        }

        // Audi A4 B9.5 Multifunction Steering Wheel & Android Auto Media Keys (>>|, |<<, Play/Pause)
        if (keyCode == KeyEvent.KEYCODE_MEDIA_NEXT
                || keyCode == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD
                || keyCode == KeyEvent.KEYCODE_MEDIA_PREVIOUS
                || keyCode == KeyEvent.KEYCODE_MEDIA_REWIND
                || keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                || keyCode == KeyEvent.KEYCODE_MEDIA_PLAY
                || keyCode == KeyEvent.KEYCODE_MEDIA_PAUSE
                || keyCode == KeyEvent.KEYCODE_HEADSETHOOK) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                if (keyCode == KeyEvent.KEYCODE_MEDIA_NEXT || keyCode == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
                    dispatchCarMediaCommandFromNative("next");
                } else if (keyCode == KeyEvent.KEYCODE_MEDIA_PREVIOUS || keyCode == KeyEvent.KEYCODE_MEDIA_REWIND) {
                    dispatchCarMediaCommandFromNative("prev");
                } else if (keyCode == KeyEvent.KEYCODE_MEDIA_PLAY) {
                    dispatchCarMediaCommandFromNative("play");
                } else if (keyCode == KeyEvent.KEYCODE_MEDIA_PAUSE) {
                    dispatchCarMediaCommandFromNative("pause");
                } else {
                    dispatchCarMediaCommandFromNative("play_pause");
                }
            }
            return true;
        }

        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.hasExtra("car_media_command")) {
            final String cmd = intent.getStringExtra("car_media_command");
            mainHandler.postDelayed(() -> dispatchCarMediaCommandFromNative(cmd), 300);
            return;
        }
        String targetUrl = resolveLaunchUrl(intent);
        if (webView != null && targetUrl != null) {
            webView.loadUrl(targetUrl);
        }
    }

    private String resolveLaunchUrl(Intent intent) {
        if (intent != null && intent.getData() != null) {
            Uri data = intent.getData();
            if (APP_HOST.equals(data.getHost())) {
                return data.toString();
            }
        }
        return APP_BASE_URL;
    }

    private void initTextToSpeech() {
        textToSpeech = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true;
                try {
                    // CRITICAL FOR AUDI A4 B9.5 MIB3 & ANDROID AUTO:
                    // Use CONTENT_TYPE_MUSIC (never CONTENT_TYPE_SPEECH) so Android Auto routes TTS to the primary
                    // Media A2DP channel and mutes the car's FM/DAB radio instead of mixing voice over the radio!
                    AudioAttributes attrs = CarMediaBrowserService.buildCarMusicAudioAttributes();
                    textToSpeech.setAudioAttributes(attrs);
                } catch (Exception ignored) {
                }
                textToSpeech.setLanguage(Locale.US);
                textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                        evalJs("window.__onAndroidTtsStart && window.__onAndroidTtsStart(" + JSONObject.quote(utteranceId) + ");");
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        try {
                            CarMediaBrowserService.requestExclusiveCarRadioAudioFocus(MainActivity.this);
                        } catch (Exception ignored) {
                        }
                        evalJs("window.__onAndroidTtsEnd && window.__onAndroidTtsEnd(" + JSONObject.quote(utteranceId) + ");");
                    }

                    @Override
                    public void onStop(String utteranceId, boolean interrupted) {
                        try {
                            CarMediaBrowserService.requestExclusiveCarRadioAudioFocus(MainActivity.this);
                        } catch (Exception ignored) {
                        }
                        evalJs("window.__onAndroidTtsEnd && window.__onAndroidTtsEnd(" + JSONObject.quote(utteranceId) + ");");
                    }

                    @Override
                    public void onError(String utteranceId) {
                        evalJs("window.__onAndroidTtsError && window.__onAndroidTtsError(" + JSONObject.quote(utteranceId) + ", 'tts-error');");
                    }

                    @Override
                    public void onError(String utteranceId, int errorCode) {
                        evalJs("window.__onAndroidTtsError && window.__onAndroidTtsError(" + JSONObject.quote(utteranceId) + ", 'tts-error-" + errorCode + "');");
                    }
                });
            }
        });
    }

    private void initWebView(int bgColor) {
        webView = new WebView(this) {
            @Override
            protected void onWindowVisibilityChanged(int visibility) {
                // Keep WebView renderer & JS timers active even when the phone screen is turned off (View.GONE / INVISIBLE)
                // so a driver session with a turned-off phone screen never disconnects or freezes!
                if (visibility != android.view.View.VISIBLE) {
                    super.onWindowVisibilityChanged(android.view.View.VISIBLE);
                } else {
                    super.onWindowVisibilityChanged(visibility);
                }
            }
        };
        webView.setBackgroundColor(bgColor);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);

        webView.addJavascriptInterface(new AndroidTTSBridge(), "AndroidTTS");
        webView.addJavascriptInterface(new AndroidSTTBridge(), "AndroidSTT");
        webView.addJavascriptInterface(new AndroidAppBridge(), "AndroidNativeApp");
        webView.addJavascriptInterface(new AndroidCarMediaBridge(), "AndroidCarMedia");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    return serveLocalOrOtaAsset(uri.getPath());
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme();
                String path = uri.getPath() != null ? uri.getPath() : "";
                if (path.endsWith(".apk") || path.contains("android-apk")) {
                    try {
                        Uri externalApkUri = Uri.parse("https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app/api/download/android-apk?t=" + System.currentTimeMillis());
                        Intent external = new Intent(Intent.ACTION_VIEW, externalApkUri);
                        external.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(external);
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                if (APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    return false;
                }
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme)) {
                    try {
                        Intent external = new Intent(Intent.ACTION_VIEW, uri);
                        startActivity(external);
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                return false;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                mainHandler.post(() -> {
                    boolean needsAudio = false;
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                            needsAudio = true;
                            break;
                        }
                    }
                    if (!needsAudio) {
                        request.grant(request.getResources());
                        return;
                    }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(request.getResources());
                    } else {
                        pendingWebPermissionRequest = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_RECORD_AUDIO);
                    }
                });
            }
        });

        setContentView(webView);
    }

    /**
     * Serves files from OTA overlay directory (getFilesDir()/ota_www/) first if an OTA update downloaded a newer file,
     * falling back transparently to bundled APK assets/www/.
     */
    private WebResourceResponse serveLocalOrOtaAsset(String rawPath) {
        String cleanPath = (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath))
                ? "index.html"
                : rawPath.replaceFirst("^/+", "");

        if (cleanPath.contains("..")) {
            return makeErrorResponse(403, "Forbidden");
        }

        String resolvedPath = cleanPath;
        if (cleanPath.startsWith("api/")) {
            return makeErrorResponse(404, "API route not bundled locally");
        }
        InputStream stream = openOtaOrBundledStream(resolvedPath);

        if (stream == null && !cleanPath.contains(".")) {
            resolvedPath = "index.html";
            stream = openOtaOrBundledStream("index.html");
        }

        if (stream == null) {
            return makeErrorResponse(404, "Not Found");
        }

        String mimeType = guessMimeType(resolvedPath);
        String encoding = isTextMime(mimeType) ? "UTF-8" : null;
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Cache-Control", "no-cache");
        return new WebResourceResponse(mimeType, encoding, 200, "OK", headers, stream);
    }

    private InputStream openOtaOrBundledStream(String relPath) {
        try {
            File otaFile = new File(otaWwwDir, relPath);
            if (otaFile.exists() && otaFile.isFile() && otaFile.length() > 0) {
                return new FileInputStream(otaFile);
            }
        } catch (Exception ignored) {
        }
        try {
            AssetManager assets = getAssets();
            return assets.open("www/" + relPath);
        } catch (IOException e) {
            return null;
        }
    }

    private String computeExistingFileSha256(String relPath) {
        InputStream in = openOtaOrBundledStream(relPath);
        if (in == null) return "";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[8192];
            int r;
            while ((r = in.read(buf)) != -1) {
                md.update(buf, 0, r);
            }
            byte[] digest = md.digest();
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
            }
        }
    }

    private byte[] downloadBytes(String urlStr) throws IOException {
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setRequestProperty("Cache-Control", "no-cache");
        conn.setUseCaches(false);
        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            throw new IOException("HTTP " + code + " for " + urlStr);
        }
        InputStream in = conn.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) {
            out.write(buf, 0, n);
        }
        in.close();
        conn.disconnect();
        return out.toByteArray();
    }

    private WebResourceResponse makeErrorResponse(int code, String reason) {
        ByteArrayInputStream empty = new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8));
        return new WebResourceResponse("text/plain", "UTF-8", code, reason, null, empty);
    }

    private String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        return "application/octet-stream";
    }

    private boolean isTextMime(String mime) {
        return mime.startsWith("text/")
                || mime.equals("application/javascript")
                || mime.equals("application/json")
                || mime.equals("application/manifest+json")
                || mime.equals("image/svg+xml");
    }

    private void evalJs(final String js) {
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void startNativeSttInternal() {
        mainHandler.post(() -> {
            if (!sttActive) return;

            if (!SpeechRecognizer.isRecognitionAvailable(MainActivity.this)) {
                sttActive = false;
                evalJs("window.__onAndroidSttError && window.__onAndroidSttError('service-not-allowed');");
                evalJs("window.__onAndroidSttEnd && window.__onAndroidSttEnd();");
                return;
            }

            destroySpeechRecognizer();
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(MainActivity.this);
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {
                    evalJs("window.__onAndroidSttStart && window.__onAndroidSttStart();");
                }

                @Override
                public void onBeginningOfSpeech() {}

                @Override
                public void onRmsChanged(float rmsdB) {}

                @Override
                public void onBufferReceived(byte[] buffer) {}

                @Override
                public void onEndOfSpeech() {}

                @Override
                public void onError(int error) {
                    if (!sttActive) return;
                    if (sttContinuous && (error == SpeechRecognizer.ERROR_NO_MATCH
                            || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                            || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY)) {
                        mainHandler.postDelayed(() -> {
                            if (sttActive && sttContinuous) {
                                startNativeSttInternal();
                            }
                        }, 280);
                        return;
                    }
                    String code = mapSttError(error);
                    sttActive = false;
                    evalJs("window.__onAndroidSttError && window.__onAndroidSttError(" + JSONObject.quote(code) + ");");
                    evalJs("window.__onAndroidSttEnd && window.__onAndroidSttEnd();");
                }

                @Override
                public void onResults(Bundle results) {
                    ArrayList<String> matches = results != null
                            ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                    if (matches != null && !matches.isEmpty()) {
                        String best = matches.get(0);
                        if (best != null && !best.trim().isEmpty()) {
                            evalJs("window.__onAndroidSttResult && window.__onAndroidSttResult(" + JSONObject.quote(best.trim()) + ");");
                        }
                    }
                    if (sttActive && sttContinuous) {
                        mainHandler.postDelayed(() -> {
                            if (sttActive && sttContinuous) {
                                startNativeSttInternal();
                            }
                        }, 220);
                    } else {
                        sttActive = false;
                        evalJs("window.__onAndroidSttEnd && window.__onAndroidSttEnd();");
                    }
                }

                @Override
                public void onPartialResults(Bundle partialResults) {
                    if (!sttInterim || !sttActive) return;
                    ArrayList<String> matches = partialResults != null
                            ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                    if (matches != null && !matches.isEmpty()) {
                        String partial = matches.get(0);
                        if (partial != null && !partial.trim().isEmpty()) {
                            evalJs("window.__onAndroidSttPartial && window.__onAndroidSttPartial(" + JSONObject.quote(partial.trim()) + ");");
                        }
                    }
                }

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });

            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, sttLang);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, sttLang);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, sttInterim);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

            try {
                speechRecognizer.startListening(intent);
            } catch (Exception e) {
                sttActive = false;
                evalJs("window.__onAndroidSttError && window.__onAndroidSttError('audio-capture');");
                evalJs("window.__onAndroidSttEnd && window.__onAndroidSttEnd();");
            }
        });
    }

    private String mapSttError(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "not-allowed";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "network";
            case SpeechRecognizer.ERROR_AUDIO:
                return "audio-capture";
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "no-speech";
            default:
                return "aborted";
        }
    }

    private void destroySpeechRecognizer() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
                speechRecognizer.destroy();
            } catch (Exception ignored) {
            }
            speechRecognizer = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RECORD_AUDIO) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingWebPermissionRequest != null) {
                if (granted) {
                    pendingWebPermissionRequest.grant(pendingWebPermissionRequest.getResources());
                } else {
                    pendingWebPermissionRequest.deny();
                }
                pendingWebPermissionRequest = null;
            }
            if (pendingSttStartAfterPermission) {
                pendingSttStartAfterPermission = false;
                if (granted && sttActive) {
                    startNativeSttInternal();
                } else {
                    sttActive = false;
                    evalJs("window.__onAndroidSttError && window.__onAndroidSttError('not-allowed');");
                    evalJs("window.__onAndroidSttEnd && window.__onAndroidSttEnd();");
                }
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        sttActive = false;
        destroySpeechRecognizer();
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Exception ignored) {
            }
            textToSpeech = null;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private class AndroidCarMediaBridge {
        @JavascriptInterface
        public void updateMediaSession(
                final String title,
                final String artist,
                final String album,
                final boolean isPlaying,
                final int trackNum,
                final int totalTracks
        ) {
            mainHandler.post(() -> {
                try {
                    CarMediaBrowserService.applySessionStateAndMetadata(
                            MainActivity.this,
                            title,
                            artist,
                            album,
                            isPlaying,
                            trackNum,
                            totalTracks
                    );
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void clearMediaSession() {
            mainHandler.post(() -> {
                try {
                    CarMediaBrowserService.applySessionStateAndMetadata(
                            MainActivity.this,
                            "Fluent Buddy • Tryb Kierowcy",
                            "Gotowy do trasy • Audi A4 B9.5 Android Auto",
                            "Fluent Buddy Hands-Free",
                            false,
                            1,
                            1
                    );
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void engageCarRadioMute(final boolean enable) {
            mainHandler.post(() -> {
                try {
                    CarMediaBrowserService.engageExclusiveCarRadioMute(MainActivity.this, enable);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public boolean isCarRadioMuteActive() {
            try {
                return CarMediaBrowserService.isCarRadioMuteEngaged();
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public void openAndroidAutoSettings() {
            mainHandler.post(() -> {
                try {
                    Intent aaIntent = getPackageManager().getLaunchIntentForPackage("com.google.android.projection.gearhead");
                    if (aaIntent != null) {
                        aaIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(aaIntent);
                        return;
                    }
                } catch (Exception ignored) {
                }
                try {
                    Intent explicitAa = new Intent();
                    explicitAa.setClassName(
                            "com.google.android.projection.gearhead",
                            "com.google.android.projection.gearhead.companion.settings.DefaultSettingsActivity"
                    );
                    explicitAa.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(explicitAa);
                    return;
                } catch (Exception ignored) {
                }
                try {
                    Intent appDetails = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    appDetails.setData(Uri.parse("package:com.google.android.projection.gearhead"));
                    appDetails.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(appDetails);
                    return;
                } catch (Exception ignored) {
                }
                try {
                    Intent btSettings = new Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS);
                    btSettings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(btSettings);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public boolean isCarMediaServiceRegistered() {
            try {
                Intent probe = new Intent("android.media.browse.MediaBrowserService");
                probe.setPackage(getPackageName());
                java.util.List<?> services = getPackageManager().queryIntentServices(probe, 0);
                return services != null && !services.isEmpty();
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String getNativeApkVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception ignored) {
                return "unknown";
            }
        }

        @JavascriptInterface
        public void downloadLatestApkInBrowser() {
            mainHandler.post(() -> {
                try {
                    Uri externalApkUri = Uri.parse("https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app/api/download/android-apk?t=" + System.currentTimeMillis());
                    Intent external = new Intent(Intent.ACTION_VIEW, externalApkUri);
                    external.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(external);
                } catch (Exception ignored) {
                }
            });
        }
    }

    private class AndroidTTSBridge {
        @JavascriptInterface
        public void speak(final String text, final String lang, final float rate, final float pitch, final String utteranceId) {
            mainHandler.post(() -> {
                // Ensure any active SpeechRecognizer is fully stopped before TTS begins speaking so STT never steals audio focus
                if (sttActive || speechRecognizer != null) {
                    sttActive = false;
                    sttContinuous = false;
                    destroySpeechRecognizer();
                }
                enforceMediaAudioMode();
                try {
                    CarMediaBrowserService.requestExclusiveCarRadioAudioFocus(MainActivity.this);
                } catch (Exception ignored) {
                }
                if (!ttsReady || textToSpeech == null || text == null || text.trim().isEmpty()) {
                    evalJs("window.__onAndroidTtsEnd && window.__onAndroidTtsEnd(" + JSONObject.quote(utteranceId != null ? utteranceId : "") + ");");
                    return;
                }
                try {
                    Locale locale = Locale.US;
                    if (lang != null) {
                        String low = lang.toLowerCase(Locale.ROOT);
                        if (low.startsWith("pl")) {
                            locale = new Locale("pl", "PL");
                        } else if (low.contains("gb") || low.contains("uk")) {
                            locale = Locale.UK;
                        } else if (low.contains("au")) {
                            locale = new Locale("en", "AU");
                        }
                    }
                    textToSpeech.setLanguage(locale);
                    textToSpeech.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
                    textToSpeech.setPitch(Math.max(0.5f, Math.min(2.0f, pitch)));
                    Bundle params = new Bundle();
                    params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId);
                    params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
                    textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
                } catch (Exception e) {
                    evalJs("window.__onAndroidTtsError && window.__onAndroidTtsError(" + JSONObject.quote(utteranceId != null ? utteranceId : "") + ", 'speak-exception');");
                }
            });
        }

        @JavascriptInterface
        public void stop() {
            mainHandler.post(() -> {
                if (textToSpeech != null) {
                    try {
                        textToSpeech.stop();
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public boolean isSpeaking() {
            try {
                return ttsReady && textToSpeech != null && textToSpeech.isSpeaking();
            } catch (Exception e) {
                return false;
            }
        }
    }

    private class AndroidSTTBridge {
        @JavascriptInterface
        public void startListening(final String lang, final boolean continuous, final boolean interimResults) {
            mainHandler.post(() -> {
                enforceMediaAudioMode();
                sttLang = (lang != null && !lang.trim().isEmpty()) ? lang.trim() : "en-US";
                sttContinuous = continuous;
                sttInterim = interimResults;
                sttActive = true;

                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingSttStartAfterPermission = true;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_RECORD_AUDIO);
                    return;
                }
                startNativeSttInternal();
            });
        }

        @JavascriptInterface
        public void stopListening() {
            mainHandler.post(() -> {
                sttActive = false;
                sttContinuous = false;
                if (speechRecognizer != null) {
                    try {
                        speechRecognizer.stopListening();
                    } catch (Exception ignored) {
                    }
                    destroySpeechRecognizer();
                }
            });
        }

        @JavascriptInterface
        public void cancelListening() {
            mainHandler.post(() -> {
                sttActive = false;
                sttContinuous = false;
                destroySpeechRecognizer();
                evalJs("window.__onAndroidSttEnd && window.__onAndroidSttEnd();");
            });
        }
    }

    private static int compareSemVer(String v1, String v2) {
        String c1 = (v1 == null ? "" : v1.trim()).replaceFirst("^[vV]", "").split("[\\s(-]")[0];
        String c2 = (v2 == null ? "" : v2.trim()).replaceFirst("^[vV]", "").split("[\\s(-]")[0];
        String[] p1 = c1.split("\\.");
        String[] p2 = c2.split("\\.");
        int len = Math.max(p1.length, p2.length);
        for (int i = 0; i < len; i++) {
            int n1 = 0;
            int n2 = 0;
            try {
                if (i < p1.length && !p1[i].isEmpty()) n1 = Integer.parseInt(p1[i]);
            } catch (Exception ignored) {}
            try {
                if (i < p2.length && !p2[i].isEmpty()) n2 = Integer.parseInt(p2[i]);
            } catch (Exception ignored) {}
            if (n1 > n2) return 1;
            if (n1 < n2) return -1;
        }
        return 0;
    }

    private String getInstalledOrOtaVersion() {
        try {
            InputStream in = openOtaOrBundledStream("ota-manifest.json");
            if (in != null) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                in.close();
                JSONObject obj = new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
                String v = obj.optString("version", "").trim();
                if (!v.isEmpty()) return v;
            }
        } catch (Exception ignored) {
        }
        return "3.26.6";
    }

    private class AndroidAppBridge {
        @JavascriptInterface
        public String getVersionName() {
            return getInstalledOrOtaVersion();
        }

        @JavascriptInterface
        public void enforceMediaVolumeStream() {
            mainHandler.post(() -> {
                enforceMediaAudioMode();
                mainHandler.postDelayed(() -> enforceMediaAudioMode(), 250);
                mainHandler.postDelayed(() -> enforceMediaAudioMode(), 800);
            });
        }

        @JavascriptInterface
        public void keepScreenOn(final boolean enabled) {
            mainHandler.post(() -> {
                if (enabled) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void setScreenBacklightDimmed(final boolean dimmed) {
            mainHandler.post(() -> {
                try {
                    Window window = getWindow();
                    WindowManager.LayoutParams lp = window.getAttributes();
                    lp.screenBrightness = dimmed ? 0.001f : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                    window.setAttributes(lp);
                    if (dimmed) {
                        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void requestIgnoreBatteryOptimizations() {
            mainHandler.post(() -> {
                try {
                    android.os.PowerManager pm = (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
                    if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                        Intent intent = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                        intent.setData(Uri.parse("package:" + getPackageName()));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void restartApp() {
            mainHandler.post(() -> {
                if (webView != null) {
                    webView.clearCache(true);
                    webView.loadUrl(APP_BASE_URL + "?updated=" + System.currentTimeMillis());
                }
            });
        }

        /**
         * Downloads ota-manifest.json from GitHub raw URL and/or release server URL,
         * chooses the newest valid version, strictly prevents downgrading to an older version,
         * compares SHA-256 of every file against local/bundled assets, downloads and replaces
         * changed files in getFilesDir()/ota_www/, and triggers window.__onAndroidOtaComplete.
         */
        @JavascriptInterface
        public void performOtaUpdate(final String sourceBaseUrl, final boolean isGitHubRaw) {
            new Thread(() -> {
                try {
                    final String fallbackServerBase = "https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app";
                    final String preServerBase = "https://ais-pre-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app";
                    String cleanBase = sourceBaseUrl != null ? sourceBaseUrl.trim().replaceAll("/+$", "") : "";
                    if (cleanBase.isEmpty()) {
                        cleanBase = fallbackServerBase;
                    }

                    String currentInstalledVer = getInstalledOrOtaVersion();

                    byte[] ghManifestBytes = null;
                    JSONObject ghManifest = null;
                    String ghVer = "";

                    if (isGitHubRaw || cleanBase.contains("raw.githubusercontent.com")) {
                        try {
                            ghManifestBytes = downloadBytes(cleanBase + "/public/ota-manifest.json?t=" + System.currentTimeMillis());
                        } catch (Exception firstErr) {
                            try {
                                ghManifestBytes = downloadBytes(cleanBase + "/ota-manifest.json?t=" + System.currentTimeMillis());
                            } catch (Exception ignored) {
                            }
                        }
                        if (ghManifestBytes != null) {
                            String s = new String(ghManifestBytes, StandardCharsets.UTF_8).trim();
                            if (s.startsWith("{")) {
                                ghManifest = new JSONObject(s);
                                ghVer = ghManifest.optString("version", "");
                            }
                        }
                    }

                    byte[] srvManifestBytes = null;
                    JSONObject srvManifest = null;
                    String srvVer = "";
                    String activeServerBase = fallbackServerBase;

                    for (String candidateSrv : new String[]{
                            (!isGitHubRaw && !cleanBase.contains("raw.githubusercontent.com")) ? cleanBase : fallbackServerBase,
                            preServerBase
                    }) {
                        try {
                            byte[] b = downloadBytes(candidateSrv + "/api/ota/manifest?t=" + System.currentTimeMillis());
                            String s = new String(b, StandardCharsets.UTF_8).trim();
                            if (s.startsWith("{")) {
                                JSONObject candObj = new JSONObject(s);
                                String candVer = candObj.optString("version", "");
                                if (srvManifest == null || compareSemVer(candVer, srvVer) > 0) {
                                    srvManifestBytes = b;
                                    srvManifest = candObj;
                                    srvVer = candVer;
                                    activeServerBase = candidateSrv;
                                }
                            }
                        } catch (Exception ignored) {
                            try {
                                byte[] b = downloadBytes(candidateSrv + "/ota-manifest.json?t=" + System.currentTimeMillis());
                                String s = new String(b, StandardCharsets.UTF_8).trim();
                                if (s.startsWith("{")) {
                                    JSONObject candObj = new JSONObject(s);
                                    String candVer = candObj.optString("version", "");
                                    if (srvManifest == null || compareSemVer(candVer, srvVer) > 0) {
                                        srvManifestBytes = b;
                                        srvManifest = candObj;
                                        srvVer = candVer;
                                        activeServerBase = candidateSrv;
                                    }
                                }
                            } catch (Exception ignored2) {
                            }
                        }
                    }

                    // Pick whichever source (GitHub raw vs live release server) has the newer version
                    boolean useGitHubSource = false;
                    byte[] manifestBytes = null;
                    JSONObject manifest = null;

                    if (ghManifest != null && srvManifest != null) {
                        if (compareSemVer(ghVer, srvVer) >= 0) {
                            useGitHubSource = true;
                            manifestBytes = ghManifestBytes;
                            manifest = ghManifest;
                        } else {
                            useGitHubSource = false;
                            manifestBytes = srvManifestBytes;
                            manifest = srvManifest;
                        }
                    } else if (ghManifest != null) {
                        useGitHubSource = true;
                        manifestBytes = ghManifestBytes;
                        manifest = ghManifest;
                    } else if (srvManifest != null) {
                        useGitHubSource = false;
                        manifestBytes = srvManifestBytes;
                        manifest = srvManifest;
                    } else {
                        throw new IOException("Nie udało się pobrać manifestu aktualizacji ani z GitHub, ani z serwera wydań.");
                    }

                    String version = manifest.optString("version", currentInstalledVer);
                    String commitHash = manifest.optString("commitHash", "latest");

                    // STRICT DOWNGRADE GUARD: Never overwrite the app with an older version!
                    if (compareSemVer(version, currentInstalledVer) < 0) {
                        JSONObject upToDateRes = new JSONObject();
                        upToDateRes.put("success", true);
                        upToDateRes.put("version", currentInstalledVer);
                        upToDateRes.put("commitHash", commitHash);
                        upToDateRes.put("updatedCount", 0);
                        upToDateRes.put("updatedFiles", new JSONArray());
                        evalJs("window.__onAndroidOtaComplete && window.__onAndroidOtaComplete(" + upToDateRes.toString() + ");");
                        return;
                    }

                    JSONArray files = manifest.optJSONArray("files");
                    JSONArray updatedList = new JSONArray();
                    int total = files != null ? files.length() : 0;

                    Map<File, byte[]> stagedWrites = new HashMap<>();

                    for (int i = 0; i < total; i++) {
                        JSONObject entry = files.getJSONObject(i);
                        String relPath = entry.optString("path", "").replaceFirst("^/+", "");
                        String expectedSha = entry.optString("sha256", "");
                        if (relPath.isEmpty() || relPath.contains("..")) continue;

                        String currentSha = computeExistingFileSha256(relPath);
                        if (!expectedSha.isEmpty() && expectedSha.equalsIgnoreCase(currentSha)) {
                            continue;
                        }

                        byte[] fileData = null;
                        if (useGitHubSource) {
                            try {
                                fileData = downloadBytes(cleanBase + "/dist/" + relPath);
                            } catch (Exception e1) {
                                try {
                                    fileData = downloadBytes(cleanBase + "/" + relPath);
                                } catch (Exception e2) {
                                    fileData = downloadBytes(activeServerBase + "/api/ota/file?path=" + URLEncoder.encode(relPath, "UTF-8"));
                                }
                            }
                        } else {
                            try {
                                fileData = downloadBytes(activeServerBase + "/api/ota/file?path=" + URLEncoder.encode(relPath, "UTF-8"));
                            } catch (Exception e1) {
                                try {
                                    fileData = downloadBytes(activeServerBase + "/" + relPath);
                                } catch (Exception e2) {
                                    if (cleanBase.contains("raw.githubusercontent.com")) {
                                        fileData = downloadBytes(cleanBase + "/dist/" + relPath);
                                    } else {
                                        throw e1;
                                    }
                                }
                            }
                        }

                        if (fileData == null || fileData.length == 0) {
                            throw new IOException("Nie znaleziono pliku aktualizacji: " + relPath);
                        }

                        // Guard against HTML 404 page replacing a JS or CSS bundle
                        if ((relPath.endsWith(".js") || relPath.endsWith(".css")) && fileData.length > 15) {
                            String head = new String(fileData, 0, Math.min(64, fileData.length), StandardCharsets.UTF_8).trim().toLowerCase(Locale.ROOT);
                            if (head.startsWith("<!doctype html") || head.startsWith("<html") || head.equals("404: not found")) {
                                continue;
                            }
                        }

                        File destFile = new File(otaWwwDir, relPath);
                        stagedWrites.put(destFile, fileData);
                        updatedList.put(relPath);
                    }

                    // Write all staged files only after every changed file has been downloaded and verified
                    for (Map.Entry<File, byte[]> item : stagedWrites.entrySet()) {
                        File destFile = item.getKey();
                        File parent = destFile.getParentFile();
                        if (parent != null && !parent.exists()) {
                            parent.mkdirs();
                        }
                        FileOutputStream fos = new FileOutputStream(destFile);
                        fos.write(item.getValue());
                        fos.flush();
                        fos.close();
                    }

                    // Save updated ota-manifest.json inside ota_www
                    if (manifestBytes != null) {
                        File localManifestFile = new File(otaWwwDir, "ota-manifest.json");
                        FileOutputStream mfos = new FileOutputStream(localManifestFile);
                        mfos.write(manifestBytes);
                        mfos.close();
                    }

                    JSONObject result = new JSONObject();
                    result.put("success", true);
                    result.put("version", version);
                    result.put("commitHash", commitHash);
                    result.put("updatedCount", updatedList.length());
                    result.put("updatedFiles", updatedList);

                    evalJs("window.__onAndroidOtaComplete && window.__onAndroidOtaComplete(" + result.toString() + ");");
                } catch (Exception e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("success", false);
                        err.put("error", e.getMessage() != null ? e.getMessage() : "Błąd aktualizacji OTA");
                        evalJs("window.__onAndroidOtaComplete && window.__onAndroidOtaComplete(" + err.toString() + ");");
                    } catch (Exception ignored) {
                    }
                }
            }).start();
        }
    }
}
