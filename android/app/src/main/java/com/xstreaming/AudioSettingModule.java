package com.xstreaming;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.xstreaming.webrtc.LowLatencyVideoDecoderFactory;

public class AudioSettingModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext reactContext;

    public AudioSettingModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @Override
    public String getName() {
        return "AudioSettingModule";
    }

    @ReactMethod
    public void setStereoEnabled(boolean enabled) {
        AudioConfig.setStereoEnabled(reactContext, enabled);
    }

    @ReactMethod
    public void setLowLatencyDecoderEnabled(boolean enabled) {
        LowLatencyDecoderConfig.setEnabled(reactContext, enabled);
    }

    @ReactMethod
    public void setAudioLabConfig(boolean llWithStereo, String audioUsage) {
        AudioConfig.setLowLatencyWithStereo(reactContext, llWithStereo);
        AudioConfig.setAudioUsageName(reactContext, audioUsage);
    }

    @ReactMethod
    public void getStreamingNativeStatus(Promise promise) {
        try {
            WritableMap map = Arguments.createMap();
            boolean prefEnabled = LowLatencyDecoderConfig.isEnabled(reactContext);
            boolean factoryInstalled = LowLatencyDecoderConfig.wasFactoryInstalled();
            map.putBoolean("llDecoderPref", prefEnabled);
            map.putBoolean("llDecoderFactory", factoryInstalled);
            map.putString("llDecoderWrapper", LowLatencyVideoDecoderFactory.getWrapperStatus());
            map.putString("audioPath", AudioConfig.getPathSummary(reactContext));
            promise.resolve(map);
        } catch (Throwable tr) {
            promise.reject("STREAMING_STATUS_ERROR", tr);
        }
    }
}
