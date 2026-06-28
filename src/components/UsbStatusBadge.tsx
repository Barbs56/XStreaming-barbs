import React from 'react';
import {StyleSheet, View} from 'react-native';
import {Text, useTheme} from 'react-native-paper';
import {useSelector} from 'react-redux';

/**
 * Maps the raw Java controller class name to a short user-facing label.
 * Add entries here as new controller types are supported.
 */
const CONTROLLER_LABELS: Record<string, string> = {
  XboxOneController: 'Xbox One/S/X',
  Xbox360Controller: 'Xbox 360',
  Xbox360WirelessDongle: 'Xbox 360 Wireless',
  DualSenseController: 'DualSense',
};

/**
 * Floating pill displayed when USB driver override is active.
 * Shows the detected controller type so the user can confirm the correct
 * XInput/HID mode was picked up before streaming.
 *
 * Reads usbConnected and usbController from Redux — kept live by UsbEventBridge
 * via the onUsbStateChanged native event emitted by UsbRumbleManager.
 */
const UsbStatusBadge: React.FC = () => {
  const usbConnected = useSelector((state: any) => state.usbConnected);
  const usbController = useSelector((state: any) => state.usbController);
  const theme = useTheme();

  if (!usbConnected) {
    return null;
  }

  const controllerLabel =
    CONTROLLER_LABELS[usbController] || usbController || 'Unknown Controller';

  return (
    <View
      style={[
        styles.pill,
        {backgroundColor: theme.colors.primaryContainer ?? 'rgba(0,0,0,0.55)'},
      ]}>
      <Text
        style={[
          styles.text,
          {color: theme.colors.onPrimaryContainer ?? '#fff'},
        ]}
        numberOfLines={1}>
        {`⚡ ${controllerLabel}  •  Menu Navigation Requires Touch`}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
  },
});

export default UsbStatusBadge;
