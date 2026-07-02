package com.xstreaming.input;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.InputDevice;

import com.xstreaming.UsbRumbleManager;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;

public class UsbDriverService extends Service implements UsbDriverListener {
    private static final String ACTION_USB_PERMISSION =
            "com.xstreaming.USB_PERMISSION";
    private UsbManager usbManager;
    private boolean started;

    private final UsbEventReceiver receiver = new UsbEventReceiver();
    private final UsbDriverBinder binder = new UsbDriverBinder();

    private static final long ATTACH_DEBOUNCE_MS = 1000;
    private static final long REENUM_GRACE_MS = 8000;
    private static final long[] PERMISSION_RETRY_DELAYS_MS = {100, 300, 700, 1500, 3000};

    private final ArrayList<AbstractController> controllers = new ArrayList<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Set<String> pendingPermissionDevices = new HashSet<>();

    private UsbDriverListener listener;
    private UsbDriverStateListener stateListener;
    private int nextDeviceId;
    private int lastDetachedVendorId = -1;
    private int lastDetachedProductId = -1;
    private long lastDetachedUptimeMs = 0;

    @Override
    public void reportControllerState(int controllerId, int buttonFlags, float leftStickX, float leftStickY,
                                      float rightStickX, float rightStickY, float leftTrigger, float rightTrigger) {
        // Call through to the client's listener
        if (listener != null) {
            listener.reportControllerState(controllerId, buttonFlags, leftStickX, leftStickY, rightStickX, rightStickY, leftTrigger, rightTrigger);
        }
    }

    @Override
    public void deviceRemoved(AbstractController controller) {
        Log.d("UsbDriverService", "deviceRemoved");
        // Remove the the controller from our list (if not removed already)
        controllers.remove(controller);

        // Call through to the client's listener
        if (listener != null) {
            listener.deviceRemoved(controller);
            if (controllers.isEmpty()) {
                UsbRumbleManager.setHasValidUsbDevice(false);
            }
        }
    }

    @Override
    public void deviceAdded(AbstractController controller) {
        Log.d("UsbDriverService", "deviceAdded");
        // Call through to the client's listener
        if (listener != null) {
            listener.deviceAdded(controller);
            UsbRumbleManager.setHasValidUsbDevice(true);
        }
    }

    public class UsbEventReceiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent.getAction();

            if (action.equals(UsbManager.ACTION_USB_DEVICE_ATTACHED)) {
                final UsbDevice device = getUsbDeviceExtra(intent);
                if (device == null) {
                    return;
                }

                // Let the kernel finish re-enumeration (headphone jack on Kishi, etc.)
                handler.postDelayed(() -> handleUsbDeviceState(device, false), ATTACH_DEBOUNCE_MS);
            }
            else if (action.equals(UsbManager.ACTION_USB_DEVICE_DETACHED)) {
                UsbDevice device = getUsbDeviceExtra(intent);
                if (device != null) {
                    handleUsbDeviceDetached(device);
                }
            }
            else if (action.equals(ACTION_USB_PERMISSION)) {
                UsbDevice device = getUsbDeviceExtra(intent);

                if (device != null) {
                    pendingPermissionDevices.remove(device.getDeviceName());
                }

                if (stateListener != null) {
                    stateListener.onUsbPermissionPromptCompleted();
                }

                if (device != null &&
                        intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) {
                    openControllerForDevice(device);
                }
            }
        }
    }

    public class UsbDriverBinder extends Binder {
        public void setListener(UsbDriverListener listener) {
            UsbDriverService.this.listener = listener;

            // Report all controllerMap that already exist
            if (listener != null) {
                for (AbstractController controller : controllers) {
                    listener.deviceAdded(controller);
                }
            }
        }

        public void setStateListener(UsbDriverStateListener stateListener) {
            UsbDriverService.this.stateListener = stateListener;
        }

        public void start() {
            UsbDriverService.this.start();
        }

        public void stop() {
            UsbDriverService.this.stop();
        }

        /**
         * Release all active controller claims then re-enumerate attached USB devices
         * using the current bind_usb_device setting.  Called when the user toggles
         * the override setting while a controller is already plugged in, so the claim
         * state updates immediately without requiring a physical replug.
         */
        public void restart() {
            UsbDriverService.this.stop();
            UsbDriverService.this.start();
        }

        /**
         * Called when MainActivity receives USB_DEVICE_ATTACHED via the manifest
         * intent filter. That path auto-grants permission for devices in device_filter.xml
         * without showing the system dialog — but only if we open through the Activity.
         */
        public void onManifestUsbDeviceAttached(UsbDevice device) {
            if (device == null) {
                return;
            }
            Log.d("UsbDriverService", "Manifest USB attach: " + device.getDeviceName());
            handleUsbDeviceState(device, true);
        }
    }

    private static UsbDevice getUsbDeviceExtra(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice.class);
        }
        return intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
    }

    private boolean isRecentReenumeration(UsbDevice device) {
        if (lastDetachedVendorId < 0) {
            return false;
        }
        long elapsed = SystemClock.uptimeMillis() - lastDetachedUptimeMs;
        return elapsed >= 0 && elapsed <= REENUM_GRACE_MS &&
                device.getVendorId() == lastDetachedVendorId &&
                device.getProductId() == lastDetachedProductId;
    }

    private boolean hasActiveControllerFor(UsbDevice device) {
        for (AbstractController controller : controllers) {
            if (controller.getVendorId() == device.getVendorId() &&
                    controller.getProductId() == device.getProductId()) {
                return true;
            }
        }
        return false;
    }

    private void handleUsbDeviceDetached(UsbDevice device) {
        Log.d("UsbDriverService", "USB detached: " + device.getDeviceName());
        lastDetachedVendorId = device.getVendorId();
        lastDetachedProductId = device.getProductId();
        lastDetachedUptimeMs = SystemClock.uptimeMillis();
        pendingPermissionDevices.remove(device.getDeviceName());

        for (int i = controllers.size() - 1; i >= 0; i--) {
            AbstractController controller = controllers.get(i);
            if (controller.getVendorId() == device.getVendorId() &&
                    controller.getProductId() == device.getProductId()) {
                controllers.remove(i);
                controller.stop();
            }
        }

        if (controllers.isEmpty()) {
            UsbRumbleManager.setHasValidUsbDevice(false);
        }
    }

    private void handleUsbDeviceState(UsbDevice device, boolean fromManifestAttach) {
        if (device == null) {
            return;
        }

        boolean bindAllUsb = UsbRumbleManager.getBindUsbDevice();
        if (!shouldClaimDevice(device, bindAllUsb)) {
            return;
        }

        if (hasActiveControllerFor(device)) {
            Log.d("UsbDriverService", "Controller already active for " + device.getDeviceName());
            return;
        }

        Log.d("UsbDriverService", "handleUsbDeviceState: " + device.getDeviceName() +
                " manifest=" + fromManifestAttach + " reenum=" + isRecentReenumeration(device));

        if (usbManager.hasPermission(device)) {
            openControllerForDevice(device);
            return;
        }

        // Headphone jack re-enumeration and manifest USB_DEVICE_ATTACHED can auto-grant
        // permission via device_filter.xml. Retry briefly before showing the dialog.
        if (fromManifestAttach || isRecentReenumeration(device)) {
            waitForPermissionThenOpen(device, 0, true);
            return;
        }

        requestPermissionForDevice(device);
    }

    private void waitForPermissionThenOpen(UsbDevice device, int attempt, boolean allowPromptAfterRetries) {
        if (hasActiveControllerFor(device)) {
            return;
        }

        if (usbManager.hasPermission(device)) {
            openControllerForDevice(device);
            return;
        }

        if (attempt >= PERMISSION_RETRY_DELAYS_MS.length) {
            if (allowPromptAfterRetries) {
                requestPermissionForDevice(device);
            } else {
                Log.d("UsbDriverService", "Permission still missing after retries for " + device.getDeviceName());
            }
            return;
        }

        handler.postDelayed(
                () -> waitForPermissionThenOpen(device, attempt + 1, allowPromptAfterRetries),
                PERMISSION_RETRY_DELAYS_MS[attempt]);
    }

    private void requestPermissionForDevice(UsbDevice device) {
        String deviceName = device.getDeviceName();
        if (pendingPermissionDevices.contains(deviceName)) {
            Log.d("UsbDriverService", "Permission request already pending for " + deviceName);
            return;
        }

        try {
            if (stateListener != null) {
                stateListener.onUsbPermissionPromptStarting();
            }

            int intentFlags = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intentFlags |= PendingIntent.FLAG_MUTABLE;
            }

            Intent i = new Intent(ACTION_USB_PERMISSION);
            i.setPackage(getPackageName());

            pendingPermissionDevices.add(deviceName);
            usbManager.requestPermission(
                    device,
                    PendingIntent.getBroadcast(
                            UsbDriverService.this,
                            device.getDeviceId(),
                            i,
                            intentFlags));
        } catch (SecurityException e) {
            pendingPermissionDevices.remove(deviceName);
            Log.d("UsbDriverService", "requestPermission error: " + e);
            if (stateListener != null) {
                stateListener.onUsbPermissionPromptCompleted();
            }
        }
    }

    private void openControllerForDevice(UsbDevice device) {
        if (hasActiveControllerFor(device)) {
            return;
        }

        boolean bindAllUsb = UsbRumbleManager.getBindUsbDevice();
        if (!shouldClaimDevice(device, bindAllUsb)) {
            return;
        }

        UsbDeviceConnection connection = usbManager.openDevice(device);
        if (connection == null) {
            Log.d("UsbDriverService", "Unable to open USB device: " + device.getDeviceName());
            return;
        }

        AbstractController controller;

        if (XboxOneController.canClaimDevice(device)) {
            Log.d("UsbDriverService", "XboxOneController");
            UsbRumbleManager.setUsbController("XboxOneController");
            controller = new XboxOneController(device, connection, nextDeviceId++, this);
        }
        else if (Xbox360Controller.canClaimDevice(device)) {
            Log.d("UsbDriverService", "Xbox360Controller");
            UsbRumbleManager.setUsbController("Xbox360Controller");
            controller = new Xbox360Controller(device, connection, nextDeviceId++, this);
        }
        else if (Xbox360WirelessDongle.canClaimDevice(device)) {
            Log.d("UsbDriverService", "Xbox360WirelessDongle");
            UsbRumbleManager.setUsbController("Xbox360WirelessDongle");
            controller = new Xbox360WirelessDongle(device, connection, nextDeviceId++, this);
        }
        else if (DualSenseController.canClaimDevice(device)) {
            Log.d("UsbDriverService", "DualSenseController");
            UsbRumbleManager.setUsbController("DualSenseController");
            controller = new DualSenseController(device, connection, nextDeviceId++, this);
        }
        else {
            connection.close();
            return;
        }

        if (!controller.start()) {
            connection.close();
            return;
        }

        UsbRumbleManager.setHasValidUsbDevice(true);
        controllers.add(controller);
    }

    public static boolean isRecognizedInputDevice(UsbDevice device) {
        // Determine if this VID and PID combo matches an existing input device
        // and defer to the built-in controller support in that case.
        for (int id : InputDevice.getDeviceIds()) {
            InputDevice inputDev = InputDevice.getDevice(id);
            if (inputDev == null) {
                // Device was removed while looping
                continue;
            }

            if (inputDev.getVendorId() == device.getVendorId() &&
                    inputDev.getProductId() == device.getProductId()) {
                return true;
            }
        }

        return false;
    }

    public static boolean kernelSupportsXboxOne() {
        String kernelVersion = System.getProperty("os.version");
        Log.d("UsbDriverService", "Kernel Version: " + kernelVersion);

        if (kernelVersion == null) {
            // We'll assume this is some newer version of Android
            // that doesn't let you read the kernel version this way.
            return true;
        }
        else if (kernelVersion.startsWith("2.") || kernelVersion.startsWith("3.")) {
            // These are old kernels that definitely don't support Xbox One controllers properly
            return false;
        }
        else if (kernelVersion.startsWith("4.4.") || kernelVersion.startsWith("4.9.")) {
            // These aren't guaranteed to have backported kernel patches for proper Xbox One
            // support (though some devices will).
            return false;
        }
        else {
            // The next AOSP common kernel is 4.14 which has working Xbox One controller support
            return true;
        }
    }

    public static boolean kernelSupportsXbox360W() {
        // Check if this kernel is 4.2+ to see if the xpad driver sets Xbox 360 wireless LEDs
        // https://github.com/torvalds/linux/commit/75b7f05d2798ee3a1cc5bbdd54acd0e318a80396
        String kernelVersion = System.getProperty("os.version");
        if (kernelVersion != null) {
            if (kernelVersion.startsWith("2.") || kernelVersion.startsWith("3.") ||
                    kernelVersion.startsWith("4.0.") || kernelVersion.startsWith("4.1.")) {
                // Even if LED devices are present, the driver won't set the initial LED state.
                return false;
            }
        }

        // We know we have a kernel that should set Xbox 360 wireless LEDs, but we still don't
        // know if CONFIG_JOYSTICK_XPAD_LEDS was enabled during the kernel build. Unfortunately
        // it's not possible to detect this reliably due to Android's app sandboxing. Reading
        // /proc/config.gz and enumerating /sys/class/leds are both blocked by SELinux on any
        // relatively modern device. We will assume that CONFIG_JOYSTICK_XPAD_LEDS=y on these
        // kernels and users can override by using the settings option to claim all devices.
        return true;
    }

    public static boolean shouldClaimDevice(UsbDevice device, boolean claimAllAvailable) {
        Log.d("UsbDriverService", "UsbDevice info: " + device.toString());
        // [BARBS] XInput interfaces (XboxOne, Xbox360) are always claimed when the interface
        // exists on the device.  Android may also see these devices via their HID interface,
        // but Android NEVER uses the XInput interface — so claiming XInput does not conflict
        // with Android's HID claim.  isRecognizedInputDevice() returning true only means
        // Android has the HID interface; it says nothing about XInput availability.
        // DualSense is the only controller where the toggle matters: Android's HID path
        // fully works for DS, so we only claim it when the user explicitly enables override.
        return XboxOneController.canClaimDevice(device) ||
                Xbox360Controller.canClaimDevice(device) ||
                // Wireless dongle: keep kernel check — LED driver detection still relevant
                ((!kernelSupportsXbox360W() || claimAllAvailable) && Xbox360WirelessDongle.canClaimDevice(device)) ||
                (DualSenseController.canClaimDevice(device) && claimAllAvailable);
    }

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    private void start() {
        if (started || usbManager == null) {
            return;
        }

        started = true;

        // Register for USB attach broadcasts and permission completions
        IntentFilter filter = new IntentFilter();
        filter.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        filter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        filter.addAction(ACTION_USB_PERMISSION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(receiver, filter, RECEIVER_NOT_EXPORTED);
        }
        else {
            registerReceiver(receiver, filter);
        }

        // [OURS] BUG FIX: previously hardcoded to 'true', which caused the service to attempt
        // claiming all USB devices on startup regardless of the user's bind_usb_device setting.
        // The hot-plug path (handleUsbDeviceState) correctly reads UsbRumbleManager.getBindUsbDevice().
        // Now consistent: both startup enumeration and hot-plug respect the same setting.
        // Note: Android's USB permission system still blocks the actual claim if no permission
        // has been granted — so the real-world impact of the old hardcode was low, but it
        // created inconsistent behavior between startup and hot-plug scenarios.
        boolean bindAllUsb = UsbRumbleManager.getBindUsbDevice();

        // Enumerate existing devices
        for (UsbDevice dev : usbManager.getDeviceList().values()) {
            Log.d("UsbDriverService", "shouldClaimDevice2: " + shouldClaimDevice(dev, bindAllUsb));
            if (shouldClaimDevice(dev, bindAllUsb)) {
                handleUsbDeviceState(dev, false);
            }
        }
    }

    private void stop() {
        if (!started) {
            return;
        }

        started = false;

        // Stop the attachment receiver
        unregisterReceiver(receiver);

        // Stop all controllers
        while (controllers.size() > 0) {
            // Stop and remove the controller
            controllers.remove(0).stop();
        }
    }

    @Override
    public void onCreate() {
        Log.d("UsbDriverService", "UsbDriverService onCreate");
        this.usbManager = (UsbManager) getSystemService(Context.USB_SERVICE);
//        this.prefConfig = PreferenceConfiguration.readPreferences(this);
    }

    @Override
    public void onDestroy() {
        stop();

        // Remove listeners
        listener = null;
        stateListener = null;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return binder;
    }

    public interface UsbDriverStateListener {
        void onUsbPermissionPromptStarting();
        void onUsbPermissionPromptCompleted();
    }
}