package com.xstreaming;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;

public final class AudioConfig {
    private static final String PREF_NAME = "xstreaming_audio_config";
    private static final String KEY_STEREO_ENABLED = "enable_stereo_audio";
    private static final String KEY_LL_WITH_STEREO = "audio_ll_with_stereo";
    private static final String KEY_AUDIO_USAGE = "audio_usage";

    private AudioConfig() {}

    public static boolean isStereoEnabled(Context context) {
        SharedPreferences preferences = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return preferences.getBoolean(KEY_STEREO_ENABLED, true);
    }

    public static void setStereoEnabled(Context context, boolean enabled) {
        SharedPreferences preferences = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        preferences.edit().putBoolean(KEY_STEREO_ENABLED, enabled).apply();
    }

    public static boolean isLowLatencyWithStereo(Context context) {
        SharedPreferences preferences = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return preferences.getBoolean(KEY_LL_WITH_STEREO, false);
    }

    public static void setLowLatencyWithStereo(Context context, boolean enabled) {
        SharedPreferences preferences = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        preferences.edit().putBoolean(KEY_LL_WITH_STEREO, enabled).apply();
    }

    public static String getAudioUsageName(Context context) {
        SharedPreferences preferences = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return preferences.getString(KEY_AUDIO_USAGE, "media");
    }

    public static void setAudioUsageName(Context context, String usage) {
        SharedPreferences preferences = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        preferences.edit().putString(KEY_AUDIO_USAGE, usage == null ? "media" : usage).apply();
    }

    public static int getAudioUsage(Context context) {
        String usage = getAudioUsageName(context).toLowerCase();
        switch (usage) {
            case "game":
                return AudioAttributes.USAGE_GAME;
            case "voice":
                return AudioAttributes.USAGE_VOICE_COMMUNICATION;
            case "media":
            default:
                return AudioAttributes.USAGE_MEDIA;
        }
    }

    public static boolean shouldUseLowLatencyPlayout(Context context) {
        boolean stereoEnabled = isStereoEnabled(context);
        return !stereoEnabled || isLowLatencyWithStereo(context);
    }

    public static String getPathSummary(Context context) {
        boolean stereo = isStereoEnabled(context);
        boolean ll = shouldUseLowLatencyPlayout(context);
        String usage = getAudioUsageName(context).toUpperCase();
        return (stereo ? "stereo" : "mono")
                + " + LL "
                + (ll ? "on" : "off")
                + " + "
                + usage;
    }
}
