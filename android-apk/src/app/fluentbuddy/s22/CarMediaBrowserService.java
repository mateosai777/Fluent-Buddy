package app.fluentbuddy.s22;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaDescription;
import android.media.MediaMetadata;
import android.media.browse.MediaBrowser;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.service.media.MediaBrowserService;
import android.view.KeyEvent;

import java.util.ArrayList;
import java.util.List;

/**
 * Native Android Auto MediaBrowserService & Exclusive Car Radio Mute Controller
 * optimized for Audi A4 B9.5 (2023 MIB3 10.1" MMI + Virtual Cockpit + Multifunction Steering Wheel).
 *
 * CRITICAL FOR AUDI MIB3 & ANDROID AUTO RADIO MUTE:
 * - Android Auto routes CONTENT_TYPE_SPEECH to the Voice/Guidance overlay mixer (which plays ON TOP of FM/DAB Radio).
 * - To force Audi MIB3 to automatically MUTE the FM/DAB car radio and switch to the app's audio exclusively,
 *   we must hold AudioManager.AUDIOFOCUS_GAIN with USAGE_MEDIA + CONTENT_TYPE_MUSIC and pump an active
 *   near-silent (±1 LSB inaudible dither) stereo AudioTrack on USAGE_MEDIA + CONTENT_TYPE_MUSIC.
 */
public class CarMediaBrowserService extends MediaBrowserService {

    public static final String ROOT_ID = "fluent_buddy_audi_mib3_root";
    private static final String CHANNEL_ID = "fluent_buddy_audi_mib3_media_channel";
    private static final int NOTIFICATION_ID = 7701;

    private static final String ACTION_REPEAT = "app.fluentbuddy.s22.ACTION_REPEAT";
    private static final String ACTION_NEXT = "app.fluentbuddy.s22.ACTION_NEXT";
    private static final String ACTION_HARD = "app.fluentbuddy.s22.ACTION_HARD";

    private static MediaSession sharedSession;
    private static AudioFocusRequest audioFocusRequest;
    private static android.os.PowerManager.WakeLock cpuPartialWakeLock;
    private static volatile boolean carRadioMuteLocked = false;
    private static Thread blockerAudioThread;
    private static volatile AudioTrack blockerAudioTrack;

    private static volatile String currentTitle = "Fluent Buddy • Tryb Kierowcy";
    private static volatile String currentArtist = "Radio samochodowe wyciszone • Kanał Media aktywny";
    private static volatile String currentAlbum = "Audi A4 B9.5 • Android Auto Hands-Free";
    private static volatile boolean currentPlaying = true;
    private static volatile int currentTrackNum = 1;
    private static volatile int currentTotalTracks = 15;

    public static AudioAttributes buildCarMusicAudioAttributes() {
        return new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();
    }

    public static synchronized MediaSession ensureSharedSession(final Context context) {
        if (sharedSession != null) {
            return sharedSession;
        }
        final Context appCtx = context.getApplicationContext();
        sharedSession = new MediaSession(appCtx, "FluentBuddyAudiA4B95MediaSession");
        sharedSession.setFlags(
                MediaSession.FLAG_HANDLES_MEDIA_BUTTONS |
                MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
        );

        try {
            Intent activityIntent = new Intent(appCtx, MainActivity.class);
            PendingIntent pi = PendingIntent.getActivity(
                    appCtx,
                    0,
                    activityIntent,
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                            ? PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
                            : PendingIntent.FLAG_UPDATE_CURRENT
            );
            sharedSession.setSessionActivity(pi);
        } catch (Exception ignored) {
        }

        // Tag MediaSession with CONTENT_TYPE_MUSIC so Android Auto & Audi MIB3 switch from FM Radio to Media source
        sharedSession.setPlaybackToLocal(buildCarMusicAudioAttributes());

        sharedSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                engageExclusiveCarRadioMute(appCtx, true);
                dispatchCommandToActivity(appCtx, "play");
            }

            @Override
            public void onPause() {
                dispatchCommandToActivity(appCtx, "pause");
            }

            @Override
            public void onStop() {
                dispatchCommandToActivity(appCtx, "pause");
            }

            @Override
            public void onSkipToNext() {
                dispatchCommandToActivity(appCtx, "next");
            }

            @Override
            public void onSkipToPrevious() {
                dispatchCommandToActivity(appCtx, "prev");
            }

            @Override
            public void onFastForward() {
                dispatchCommandToActivity(appCtx, "next");
            }

            @Override
            public void onRewind() {
                dispatchCommandToActivity(appCtx, "prev");
            }

            @Override
            public void onCustomAction(String action, Bundle extras) {
                if (ACTION_REPEAT.equals(action)) {
                    dispatchCommandToActivity(appCtx, "repeat");
                } else if (ACTION_NEXT.equals(action)) {
                    dispatchCommandToActivity(appCtx, "next");
                } else if (ACTION_HARD.equals(action)) {
                    dispatchCommandToActivity(appCtx, "mark_hard");
                }
            }

            @Override
            public void onPlayFromSearch(String query, Bundle extras) {
                engageExclusiveCarRadioMute(appCtx, true);
                dispatchCommandToActivity(appCtx, "play");
            }

            @Override
            public void onPlayFromMediaId(String mediaId, Bundle extras) {
                engageExclusiveCarRadioMute(appCtx, true);
                if (mediaId == null) {
                    dispatchCommandToActivity(appCtx, "play");
                    return;
                }
                switch (mediaId) {
                    case "mode_radio":
                        dispatchCommandToActivity(appCtx, "start_radio");
                        break;
                    case "mode_interactive":
                        dispatchCommandToActivity(appCtx, "start_interactive");
                        break;
                    case "cmd_mute_radio":
                        engageExclusiveCarRadioMute(appCtx, true);
                        break;
                    case "cmd_next":
                        dispatchCommandToActivity(appCtx, "next");
                        break;
                    case "cmd_prev":
                        dispatchCommandToActivity(appCtx, "prev");
                        break;
                    case "cmd_play_pause":
                    default:
                        dispatchCommandToActivity(appCtx, "play_pause");
                        break;
                }
            }

            @Override
            public boolean onMediaButtonEvent(Intent mediaButtonIntent) {
                if (mediaButtonIntent != null) {
                    KeyEvent ke = mediaButtonIntent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                    if (ke != null && ke.getAction() == KeyEvent.ACTION_DOWN) {
                        int code = ke.getKeyCode();
                        if (code == KeyEvent.KEYCODE_MEDIA_NEXT || code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
                            dispatchCommandToActivity(appCtx, "next");
                            return true;
                        } else if (code == KeyEvent.KEYCODE_MEDIA_PREVIOUS || code == KeyEvent.KEYCODE_MEDIA_REWIND) {
                            dispatchCommandToActivity(appCtx, "prev");
                            return true;
                        } else if (code == KeyEvent.KEYCODE_MEDIA_PLAY) {
                            dispatchCommandToActivity(appCtx, "play");
                            return true;
                        } else if (code == KeyEvent.KEYCODE_MEDIA_PAUSE) {
                            dispatchCommandToActivity(appCtx, "pause");
                            return true;
                        } else if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || code == KeyEvent.KEYCODE_HEADSETHOOK) {
                            dispatchCommandToActivity(appCtx, "play_pause");
                            return true;
                        }
                    }
                }
                return super.onMediaButtonEvent(mediaButtonIntent);
            }
        });

        sharedSession.setActive(true);
        applySessionStateAndMetadata(appCtx, currentTitle, currentArtist, currentAlbum, currentPlaying, currentTrackNum, currentTotalTracks);
        return sharedSession;
    }

    /**
     * Requests permanent exclusive media audio focus (AUDIOFOCUS_GAIN + USAGE_MEDIA + CONTENT_TYPE_MUSIC)
     * so Audi MIB3 / Android Auto immediately mutes the car's FM/DAB radio.
     */
    public static void requestExclusiveCarRadioAudioFocus(final Context context) {
        try {
            final Context appCtx = context.getApplicationContext();
            AudioManager am = (AudioManager) appCtx.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;

            if (am.getMode() != AudioManager.MODE_NORMAL) {
                am.setMode(AudioManager.MODE_NORMAL);
            }

            AudioAttributes attrs = buildCarMusicAudioAttributes();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest == null) {
                    audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(attrs)
                            .setAcceptsDelayedFocusGain(true)
                            .setWillPauseWhenDucked(false)
                            .setOnAudioFocusChangeListener(focusChange -> {
                                // If another transient service (like Android TTS internal focus) releases or ducks focus,
                                // immediately reclaim AUDIOFOCUS_GAIN if carRadioMuteLocked is active so FM radio never returns!
                                if (carRadioMuteLocked && (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
                                        || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK)) {
                                    try {
                                        am.requestAudioFocus(audioFocusRequest);
                                    } catch (Exception ignored) {
                                    }
                                }
                            })
                            .build();
                }
                am.requestAudioFocus(audioFocusRequest);
            } else {
                am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * Starts or stops a continuous near-silent (±1 LSB dithered, -90 dBFS) stereo 44.1kHz PCM AudioTrack
     * on USAGE_MEDIA + CONTENT_TYPE_MUSIC.
     *
     * Why ±1 LSB dither?
     * Android Auto's projection audio router and Audi MIB3 A2DP sink monitor the media PCM stream.
     * If all samples are 0 for >2 seconds, Android Auto suspends the Media sink and Audi MIB3 unmutes FM radio!
     * Sending ±1 LSB (completely inaudible to human ears) keeps the Media channel locked 100% of the time,
     * guaranteeing the car's FM/DAB radio stays muted from the moment the app starts!
     */
    public static synchronized void engageExclusiveCarRadioMute(final Context context, final boolean enable) {
        final Context appCtx = context.getApplicationContext();
        carRadioMuteLocked = enable;

        if (!enable) {
            if (blockerAudioThread != null) {
                blockerAudioThread.interrupt();
                blockerAudioThread = null;
            }
            if (blockerAudioTrack != null) {
                try {
                    blockerAudioTrack.pause();
                    blockerAudioTrack.flush();
                    blockerAudioTrack.release();
                } catch (Exception ignored) {
                }
                blockerAudioTrack = null;
            }
            try {
                if (cpuPartialWakeLock != null && cpuPartialWakeLock.isHeld()) {
                    cpuPartialWakeLock.release();
                }
            } catch (Exception ignored) {
            }
            try {
                AudioManager am = (AudioManager) appCtx.getSystemService(Context.AUDIO_SERVICE);
                if (am != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                    am.abandonAudioFocusRequest(audioFocusRequest);
                }
            } catch (Exception ignored) {
            }
            return;
        }

        // Hold CPU PARTIAL_WAKE_LOCK so turning off the phone screen during a driving session never suspends the app
        try {
            android.os.PowerManager pm = (android.os.PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (cpuPartialWakeLock == null) {
                    cpuPartialWakeLock = pm.newWakeLock(
                            android.os.PowerManager.PARTIAL_WAKE_LOCK,
                            "FluentBuddy:CarSessionCpuWakeLock"
                    );
                    cpuPartialWakeLock.setReferenceCounted(false);
                }
                if (!cpuPartialWakeLock.isHeld()) {
                    cpuPartialWakeLock.acquire(4 * 60 * 60 * 1000L);
                }
            }
        } catch (Exception ignored) {
        }

        requestExclusiveCarRadioAudioFocus(appCtx);
        ensureSharedSession(appCtx);

        // Start CarMediaBrowserService as a true Android Foreground Service so locking the phone screen never suspends the process
        try {
            Intent svcIntent = new Intent(appCtx, CarMediaBrowserService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appCtx.startForegroundService(svcIntent);
            } else {
                appCtx.startService(svcIntent);
            }
        } catch (Exception ignored) {
        }

        if (blockerAudioThread != null && blockerAudioThread.isAlive()) {
            return;
        }

        blockerAudioThread = new Thread(() -> {
            AudioTrack track = null;
            try {
                final int sampleRate = 44100;
                int minBufBytes = AudioTrack.getMinBufferSize(
                        sampleRate,
                        AudioFormat.CHANNEL_OUT_STEREO,
                        AudioFormat.ENCODING_PCM_16BIT
                );
                if (minBufBytes <= 0) {
                    minBufBytes = sampleRate * 4;
                }
                final int bufferBytes = Math.max(minBufBytes, 8192);

                AudioAttributes attrs = buildCarMusicAudioAttributes();
                AudioFormat format = new AudioFormat.Builder()
                        .setSampleRate(sampleRate)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                        .build();

                track = new AudioTrack.Builder()
                        .setAudioAttributes(attrs)
                        .setAudioFormat(format)
                        .setBufferSizeInBytes(bufferBytes)
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .build();

                blockerAudioTrack = track;
                track.play();

                // 100ms stereo frame with ±1 LSB dither (-90 dBFS: completely inaudible, keeps Android Auto Media sink open)
                short[] ditherSamples = new short[4410 * 2];
                for (int i = 0; i < ditherSamples.length; i++) {
                    ditherSamples[i] = (short) ((i & 1) == 0 ? 1 : -1);
                }

                while (carRadioMuteLocked && !Thread.currentThread().isInterrupted()) {
                    int written = track.write(ditherSamples, 0, ditherSamples.length);
                    if (written < 0) {
                        break;
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (track != null) {
                    try {
                        track.stop();
                        track.release();
                    } catch (Exception ignored) {
                    }
                }
                if (blockerAudioTrack == track) {
                    blockerAudioTrack = null;
                }
            }
        }, "FluentBuddyAudiMib3RadioMuteStream");
        blockerAudioThread.setDaemon(true);
        blockerAudioThread.start();

        applySessionStateAndMetadata(
                appCtx,
                currentTitle,
                currentArtist,
                currentAlbum,
                true,
                currentTrackNum,
                currentTotalTracks
        );
    }

    public static boolean isCarRadioMuteEngaged() {
        return carRadioMuteLocked;
    }

    private static Notification buildMediaStyleNotification(Context context, MediaSession session, boolean isPlaying) {
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = nm.getNotificationChannel(CHANNEL_ID);
                if (channel == null) {
                    channel = new NotificationChannel(
                            CHANNEL_ID,
                            "Fluent Buddy • Android Auto & Kierowca",
                            NotificationManager.IMPORTANCE_LOW
                    );
                    channel.setDescription("Sterowanie z kierownicy Audi MIB3 i ciągła praca przy wygaszonym ekranie");
                    channel.setShowBadge(false);
                    nm.createNotificationChannel(channel);
                }
            }

            Intent openIntent = new Intent(context, MainActivity.class);
            PendingIntent contentPi = PendingIntent.getActivity(
                    context,
                    0,
                    openIntent,
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                            ? PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
                            : PendingIntent.FLAG_UPDATE_CURRENT
            );

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(context, CHANNEL_ID)
                    : new Notification.Builder(context);

            Notification.MediaStyle mediaStyle = new Notification.MediaStyle()
                    .setMediaSession(session.getSessionToken());

            builder.setSmallIcon(android.R.drawable.ic_btn_speak_now)
                    .setContentTitle(currentTitle)
                    .setContentText(currentArtist)
                    .setSubText(currentAlbum)
                    .setContentIntent(contentPi)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setOngoing(isPlaying)
                    .setStyle(mediaStyle);

            return builder.build();
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void postOrUpdateMediaStyleNotification(Context context, MediaSession session, boolean isPlaying) {
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            Notification notif = buildMediaStyleNotification(context, session, isPlaying);
            if (notif != null) {
                nm.notify(NOTIFICATION_ID, notif);
            }
        } catch (Exception ignored) {
        }
    }

    public static synchronized void applySessionStateAndMetadata(
            Context context,
            String title,
            String artist,
            String album,
            boolean isPlaying,
            int trackNumber,
            int totalTracks
    ) {
        final Context appCtx = context.getApplicationContext();
        currentTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Fluent Buddy • Kierowca";
        currentArtist = (artist != null && !artist.trim().isEmpty()) ? artist.trim() : "Trener Językowy Hands-Free";
        currentAlbum = (album != null && !album.trim().isEmpty()) ? album.trim() : "Audi A4 B9.5 • Android Auto";
        currentPlaying = isPlaying;
        currentTrackNum = Math.max(1, trackNumber);
        currentTotalTracks = Math.max(1, totalTracks);

        MediaSession session = ensureSharedSession(appCtx);
        if (isPlaying || carRadioMuteLocked) {
            requestExclusiveCarRadioAudioFocus(appCtx);
        }
        session.setActive(true);

        MediaMetadata metadata = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION, currentAlbum)
                .putLong(MediaMetadata.METADATA_KEY_TRACK_NUMBER, currentTrackNum)
                .putLong(MediaMetadata.METADATA_KEY_NUM_TRACKS, currentTotalTracks)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, -1L)
                .build();
        session.setMetadata(metadata);

        long actions =
                PlaybackState.ACTION_PLAY |
                PlaybackState.ACTION_PAUSE |
                PlaybackState.ACTION_PLAY_PAUSE |
                PlaybackState.ACTION_STOP |
                PlaybackState.ACTION_SKIP_TO_NEXT |
                PlaybackState.ACTION_SKIP_TO_PREVIOUS |
                PlaybackState.ACTION_FAST_FORWARD |
                PlaybackState.ACTION_REWIND |
                PlaybackState.ACTION_PLAY_FROM_MEDIA_ID |
                PlaybackState.ACTION_PLAY_FROM_SEARCH;

        PlaybackState state = new PlaybackState.Builder()
                .setActions(actions)
                .addCustomAction(
                        new PlaybackState.CustomAction.Builder(
                                ACTION_REPEAT,
                                "Powtórz",
                                android.R.drawable.ic_media_rew
                        ).build()
                )
                .addCustomAction(
                        new PlaybackState.CustomAction.Builder(
                                ACTION_NEXT,
                                "Następny",
                                android.R.drawable.ic_media_ff
                        ).build()
                )
                .addCustomAction(
                        new PlaybackState.CustomAction.Builder(
                                ACTION_HARD,
                                "Trudne",
                                android.R.drawable.ic_menu_revert
                        ).build()
                )
                .setState(
                        (isPlaying || carRadioMuteLocked) ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        0L,
                        1.0f
                )
                .build();
        session.setPlaybackState(state);
        postOrUpdateMediaStyleNotification(appCtx, session, isPlaying || carRadioMuteLocked);
    }

    private static void dispatchCommandToActivity(Context context, String command) {
        MainActivity active = MainActivity.getActiveInstance();
        if (active != null) {
            active.dispatchCarMediaCommandFromNative(command);
        } else {
            try {
                Intent launchIntent = new Intent(context, MainActivity.class);
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                launchIntent.putExtra("car_media_command", command);
                context.startActivity(launchIntent);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        MediaSession session = ensureSharedSession(this);
        setSessionToken(session.getSessionToken());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            MediaSession session = ensureSharedSession(this);
            Notification notif = buildMediaStyleNotification(this, session, true);
            if (notif != null) {
                if (Build.VERSION.SDK_INT >= 34) {
                    boolean hasMic = checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                            == PackageManager.PERMISSION_GRANTED;
                    int serviceType = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
                    if (hasMic) {
                        serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
                    }
                    try {
                        startForeground(NOTIFICATION_ID, notif, serviceType);
                    } catch (SecurityException se) {
                        startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(NOTIFICATION_ID, notif);
                }
            }
        } catch (Exception ignored) {
        }
        return START_STICKY;
    }

    @Override
    public BrowserRoot onGetRoot(String clientPackageName, int clientUid, Bundle rootHints) {
        Bundle extras = new Bundle();
        extras.putBoolean("android.media.browse.CONTENT_STYLE_SUPPORTED", true);
        extras.putInt("android.media.browse.CONTENT_STYLE_BROWSABLE_HINT", 1);
        extras.putInt("android.media.browse.CONTENT_STYLE_PLAYABLE_HINT", 2);
        extras.putBoolean("android.media.browse.SEARCH_SUPPORTED", true);
        return new BrowserRoot(ROOT_ID, extras);
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaBrowser.MediaItem>> result) {
        List<MediaBrowser.MediaItem> items = new ArrayList<>();
        if (ROOT_ID.equals(parentId)) {
            // Android Auto Media template requires FLAG_BROWSABLE categories at ROOT_ID (which become top tabs on the 10.1" MMI screen)
            items.add(buildBrowsableTabItem(
                    "tab_training",
                    "🚗 Trening w trasie (Radio 3s / Mikrofon)",
                    "Wybierz tryb Radio w trasie (PL ➔ 3s ➔ EN) lub Trener Interaktywny"
            ));
            items.add(buildBrowsableTabItem(
                    "tab_controls",
                    "🔇 Wyciszenie radia MMI i Sterowanie",
                    "Wymuś wyciszenie radia FM/DAB w Audi i steruj zwrotami"
            ));
        } else if ("tab_training".equals(parentId)) {
            items.add(buildPlayableItem(
                    "mode_radio",
                    "📻 „Radio w trasie” (PL ➔ Pauza ➔ EN)",
                    "Wycisza radio FM w Audi • Lektor PL czyta zwrot • Pauza w myślach • Odpowiedź EN"
            ));
            items.add(buildPlayableItem(
                    "mode_interactive",
                    "🎙️ Tryb Interaktywny (Mikrofon + Korekta 3x)",
                    "Wycisza radio FM w Audi • Odpowiadaj głośno po angielsku za kierownicą"
            ));
            items.add(buildPlayableItem(
                    "cmd_play_pause",
                    "⏯️ Wstrzymaj / Wznów sesję (Play/Pause)",
                    currentTitle + " • " + currentArtist
            ));
        } else if ("tab_controls".equals(parentId)) {
            items.add(buildPlayableItem(
                    "cmd_mute_radio",
                    "🔇 Wycisz radio FM/DAB w Audi MMI (Przełącz na Fluent Buddy)",
                    "Wymusza kanał Media (AUDIOFOCUS_GAIN) i wycisza radio samochodowe"
            ));
            items.add(buildPlayableItem(
                    "cmd_next",
                    "⏭️ Następny zwrot na trasie (>>|)",
                    "Przejdź do kolejnego zwrotu (przycisk >>| na kierownicy Audi)"
            ));
            items.add(buildPlayableItem(
                    "cmd_prev",
                    "🔁 Powtórz zwrot / Wolniej 0.80x (|<<)",
                    "Powtórz bieżący zwrot (przycisk |<< na kierownicy Audi)"
            ));
        }
        result.sendResult(items);
    }

    private MediaBrowser.MediaItem buildBrowsableTabItem(String mediaId, String title, String subtitle) {
        MediaDescription desc = new MediaDescription.Builder()
                .setMediaId(mediaId)
                .setTitle(title)
                .setSubtitle(subtitle)
                .build();
        return new MediaBrowser.MediaItem(desc, MediaBrowser.MediaItem.FLAG_BROWSABLE);
    }

    private MediaBrowser.MediaItem buildPlayableItem(String mediaId, String title, String subtitle) {
        MediaDescription desc = new MediaDescription.Builder()
                .setMediaId(mediaId)
                .setTitle(title)
                .setSubtitle(subtitle)
                .build();
        return new MediaBrowser.MediaItem(desc, MediaBrowser.MediaItem.FLAG_PLAYABLE);
    }
}
