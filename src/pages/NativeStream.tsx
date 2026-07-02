import React from 'react';
import {
  View,
  Image,
  Alert,
  NativeModules,
  NativeEventEmitter,
  StyleSheet,
  ToastAndroid,
  Platform,
  Vibration,
  AppState,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import {IconButton} from 'react-native-paper';
import {RTCView, MediaStream, RTCRtpReceiver} from 'react-native-webrtc';
import Orientation from 'react-native-orientation-locker';
import Spinner from '../components/Spinner';
import {useSelector} from 'react-redux';
import XcloudApi from '../xCloud';
import WebApi from '../web';
import {getSettings, saveSettings} from '../store/settingStore';
import {saveSettings as saveGamepadLayout} from '../store/gamepadStore';
import {useTranslation} from 'react-i18next';
import webRTCClient from '../webrtc';
import {debugFactory} from '../utils/debug';
import {GAMEPAD_MAPING} from '../common';
import {XBOX_360_GAMEPAD_MAPING} from '../common/usbGamepadMaping';
import VirtualGamepad from '../components/VirtualGamepad';
import CustomVirtualGamepad from '../components/CustomVirtualGamepad';
import VirtualGamepadEditor, {
  ButtonConfig,
} from '../components/VirtualGamepadEditor';
import PerfPanel from '../components/PerfPanel';
import RTCFsrView from '../components/RTCFsrView';
import NativeTouchOverlay from '../components/NativeTouchOverlay';
import PortraitVirtualGamepad, {
  PortraitGamepadControl,
} from '../components/PortraitVirtualGamepad';
import type {PointerWireData} from '../webrtc/Channel/Input';
import {
  normalizeMacroLoopIntervalMs,
  normalizeMacroSteps,
  VIRTUAL_MACRO_ALLOWED_BUTTONS,
  VIRTUAL_MACRO_BUTTON_NAME,
  DEFAULT_VIRTUAL_MACRO_SHORT_STEPS,
} from '../utils/virtualMacro';

const log = debugFactory('NativeStreamScreen');

const CONNECTED = 'connected';
const CLOSED = 'closed';
const FAILED = 'failed';
const DUALSENSE = 'DualSenseController';
const LIVE_GAMEPAD_PROFILE = 'LiveLayout';
const PICTURE_IN_PICTURE_MODE_CHANGED = 'pictureInPictureModeChanged';

const {
  FullScreenManager,
  GamepadManager,
  SdlGamepadManager,
  UsbRumbleManager,
  SensorModule,
  GamepadSensorModule,
  PipManager,
  NativeInputDialog,
} = NativeModules;

let defaultMaping: any = GAMEPAD_MAPING;
let triggerMax = 0.8;

const GAMEPAD_DIGITAL_KEYS = [
  'A',
  'B',
  'X',
  'Y',
  'LeftShoulder',
  'RightShoulder',
  'View',
  'Menu',
  'LeftThumb',
  'RightThumb',
  'DPadUp',
  'DPadDown',
  'DPadLeft',
  'DPadRight',
  'Nexus',
];

const SYSTEM_UI_TARGET_SHOW_MESSAGE_DIALOG =
  '/streaming/systemUi/messages/ShowMessageDialog';
const SYSTEM_UI_TARGET_SHOW_VIRTUAL_KEYBOARD =
  '/streaming/systemUi/messages/ShowVirtualKeyboard';
const STREAMING_TOUCHCONTROLS_SCOPE = '/streaming/touchcontrols';
const STOP_STREAM_TIMEOUT_MS = 5000;

const stopStreamWithTimeout = (streamApi: any) => {
  if (!streamApi || typeof streamApi.stopStream !== 'function') {
    return Promise.resolve();
  }

  let timeoutId: any;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('STOP_STREAM_TIMEOUT'));
    }, STOP_STREAM_TIMEOUT_MS);
  });

  return Promise.race([
    Promise.resolve().then(() => streamApi.stopStream()),
    timeoutPromise,
  ]).finally(() => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  });
};

const createGamepadState = (gamepadIndex = 0) => ({
  GamepadIndex: gamepadIndex,
  A: 0,
  B: 0,
  X: 0,
  Y: 0,
  LeftShoulder: 0,
  RightShoulder: 0,
  LeftTrigger: 0,
  RightTrigger: 0,
  View: 0,
  Menu: 0,
  LeftThumb: 0,
  RightThumb: 0,
  DPadUp: 0,
  DPadDown: 0,
  DPadLeft: 0,
  DPadRight: 0,
  Nexus: 0,
  LeftThumbXAxis: 0.0,
  LeftThumbYAxis: 0.0,
  RightThumbXAxis: 0.0,
  RightThumbYAxis: 0.0,
});

const resetGamepadState = (
  state: any,
  gamepadIndex = state.GamepadIndex ?? 0,
) => {
  state.GamepadIndex = gamepadIndex;
  state.A = 0;
  state.B = 0;
  state.X = 0;
  state.Y = 0;
  state.LeftShoulder = 0;
  state.RightShoulder = 0;
  state.LeftTrigger = 0;
  state.RightTrigger = 0;
  state.View = 0;
  state.Menu = 0;
  state.LeftThumb = 0;
  state.RightThumb = 0;
  state.DPadUp = 0;
  state.DPadDown = 0;
  state.DPadLeft = 0;
  state.DPadRight = 0;
  state.Nexus = 0;
  state.LeftThumbXAxis = 0.0;
  state.LeftThumbYAxis = 0.0;
  state.RightThumbXAxis = 0.0;
  state.RightThumbYAxis = 0.0;
};

const gpState = createGamepadState(0);

type NativeStreamScreenProps = {
  navigation: any;
  route: any;
  portraitMode?: boolean;
};

export function NativeStreamScreenBase({
  navigation,
  route,
  portraitMode = false,
}: NativeStreamScreenProps) {
  const {t} = useTranslation();
  const {width: screenWidth} = useWindowDimensions();
  const authentication = useSelector((state: any) => state.authentication);
  const streamingTokens = useSelector((state: any) => state.streamingTokens);
  const webToken = useSelector((state: any) => state.webToken);

  const [loading, setLoading] = React.useState(false);
  const [loadingText, setLoadingText] = React.useState('');
  const [streamApi, setStreamApi] = React.useState<any>(null);
  const [settings, setSettings] = React.useState<any>({});
  const [isExiting, setIsExiting] = React.useState(false);
  const [showModal, setShowModal] = React.useState(false);
  const [showVirtualGamepad, setShowVirtualGamepad] = React.useState(false);
  const [connectState, setConnectState] = React.useState('');
  const [performance, setPerformance] = React.useState<any>({});
  const [showPerformance, setShowPerformance] = React.useState(false);
  const inputCountRef = React.useRef(0);
  const [inputRate, setInputRate] = React.useState(0);
  const [inputOptimal, setInputOptimal] = React.useState(0);
  const [negotiatedCodec, setNegotiatedCodec] = React.useState('');
  const [messageSending, setMessageSending] = React.useState(false);
  const [showGamepadEditor, setShowGamepadEditor] = React.useState(false);
  const [editorProfile, setEditorProfile] = React.useState('');
  const [gamepadLayoutVersion, setGamepadLayoutVersion] = React.useState(0);
  const [portraitGamepadEditing, setPortraitGamepadEditing] =
    React.useState(false);
  const [openMicro, setOpenMicro] = React.useState(false);
  const [isInPictureInPicture, setIsInPictureInPicture] = React.useState(false);
  const xHomeApiRef = React.useRef<any>(undefined);
  const xCloudApiRef = React.useRef<any>(undefined);
  const isRumbling = React.useRef(false);
  const systemKeyboardTransactionRef = React.useRef<any>(null);
  const handleExitRef = React.useRef<(off?: boolean) => void | Promise<void>>(
    () => {},
  );
  const handleRemoteStreamEndRef = React.useRef<() => void>(() => {});

  // webrtc
  const [webrtcClient, setWebrtcClient] = React.useState<any>(undefined);
  const [remote, setRemote] = React.useState<any>(null);
  const remoteStream = React.useRef<any>(null);
  const keepaliveInterval = React.useRef<any>(null);
  const performanceInterval = React.useRef<any>(null);
  const connectStateRef = React.useRef<any>('');

  const gpDownEventListener = React.useRef<any>(undefined);
  const gpUpEventListener = React.useRef<any>(undefined);
  const dpDownEventListener = React.useRef<any>(undefined);
  const dpUpEventListener = React.useRef<any>(undefined);
  const stickEventListener = React.useRef<any>(undefined);
  const triggerEventListener = React.useRef<any>(undefined);
  const isRightstickMoving = React.useRef(false);
  const timer = React.useRef<any>(undefined);
  const menuLongPressTimer = React.useRef<any>(undefined);
  const menuLongPressTriggered = React.useRef(false);
  const frameTimer = React.useRef<any>(undefined);
  const audioRumbleTimer = React.useRef<any>(undefined);
  const appStateSubscription = React.useRef<any>(undefined);
  const pipEventListener = React.useRef<any>(undefined);
  const isRequestExit = React.useRef(false);
  const isConnected = React.useRef(false);
  const optionsDialogOpenRef = React.useRef(false);
  const macroSequenceTimersRef = React.useRef<any[]>([]);
  const activeMacroButtonsRef = React.useRef<Set<string>>(new Set());
  const activeMacroSticksRef = React.useRef<Set<string>>(new Set());
  const isMacroLoopRunningRef = React.useRef(false);
  const supportedSystemUis = React.useMemo(() => [10, 19], []);

  const isTriggerWork = React.useRef(false);

  React.useEffect(() => {
    let layoutTimer: any = null;
    const lockTimer = setTimeout(() => {
      if (portraitMode) {
        Orientation.lockToPortrait();
      } else {
        Orientation.lockToLandscape();
      }

      layoutTimer = setTimeout(() => {}, 100);
    }, 500);

    return () => {
      clearTimeout(lockTimer);
      if (layoutTimer) {
        clearTimeout(layoutTimer);
      }
      Orientation.unlockAllOrientations();
    };
  }, [route.params?.sessionId, route.params?.streamType, portraitMode]);

  const closeSystemKeyboardModal = React.useCallback(() => {
    NativeInputDialog?.dismiss?.();
    systemKeyboardTransactionRef.current = null;
  }, []);

  const completeSystemKeyboard = React.useCallback(
    (text: string) => {
      const transaction = systemKeyboardTransactionRef.current;
      if (
        transaction &&
        transaction.isTransaction &&
        transaction.completion &&
        typeof transaction.completion.complete === 'function'
      ) {
        transaction.completion.complete(
          JSON.stringify({
            Text: text,
          }),
        );
      }
      closeSystemKeyboardModal();
    },
    [closeSystemKeyboardModal],
  );

  const cancelSystemKeyboard = React.useCallback(() => {
    const transaction = systemKeyboardTransactionRef.current;
    if (
      transaction &&
      transaction.isTransaction &&
      transaction.completion &&
      typeof transaction.completion.cancel === 'function'
    ) {
      transaction.completion.cancel();
    }
    closeSystemKeyboardModal();
  }, [closeSystemKeyboardModal]);

  const showNativeInputDialog = React.useCallback(
    async (options: any) => {
      if (isInPictureInPicture || !NativeInputDialog?.showTextInput) {
        return null;
      }

      try {
        return await NativeInputDialog.showTextInput(options);
      } catch (error) {
        return null;
      }
    },
    [isInPictureInPicture],
  );

  const openSystemKeyboardDialog = React.useCallback(
    async (event: any, payload: any) => {
      systemKeyboardTransactionRef.current = {
        id: event.id,
        isTransaction: event.isTransaction,
        completion: event.completion,
      };

      if (
        event.isTransaction &&
        event.completion &&
        typeof event.completion.setOnRemoteCancellation === 'function'
      ) {
        const transactionId = event.id;
        event.completion.setOnRemoteCancellation(() => {
          if (systemKeyboardTransactionRef.current?.id === transactionId) {
            systemKeyboardTransactionRef.current = null;
            NativeInputDialog?.dismiss?.();
          }
        });
      }

      const result = await showNativeInputDialog({
        title: payload.TitleText || '',
        message: payload.DescriptionText || '',
        text: payload.DefaultText || '',
        hint: t('Text'),
        inputScope: payload.InputScope ?? 0,
        maxLength:
          typeof payload.MaxLength === 'number' && payload.MaxLength > 0
            ? payload.MaxLength
            : 0,
        confirmText: t('Confirm'),
        cancelText: t('Cancel'),
      });

      if (systemKeyboardTransactionRef.current?.id !== event.id) {
        return;
      }

      if (result?.action === 'confirm') {
        completeSystemKeyboard(result.text || '');
      } else {
        cancelSystemKeyboard();
      }
    },
    [cancelSystemKeyboard, completeSystemKeyboard, showNativeInputDialog, t],
  );

  const handleSystemUiEvent = React.useCallback(
    (event: any) => {
      if (!event || !event.target) {
        return false;
      }

      if (isRequestExit.current) {
        if (
          event.isTransaction &&
          event.completion &&
          typeof event.completion.cancel === 'function'
        ) {
          event.completion.cancel();
        }
        return true;
      }

      if (event.target === SYSTEM_UI_TARGET_SHOW_MESSAGE_DIALOG) {
        const payload = event.payload || {};
        const title = payload.TitleText || '';
        const content = payload.ContentText || '';
        const commandButtons = [
          {
            label: payload.CommandLabel1,
            result: 0,
          },
          {
            label: payload.CommandLabel2,
            result: 1,
          },
          {
            label: payload.CommandLabel3,
            result: 2,
          },
        ];
        let hasResponded = false;

        const completeWithResult = (result?: number) => {
          if (hasResponded) {
            return;
          }
          hasResponded = true;
          if (
            event.isTransaction &&
            event.completion &&
            typeof event.completion.complete === 'function'
          ) {
            event.completion.complete(
              JSON.stringify({
                Result: result,
              }),
            );
          }
        };

        const buttons: Array<any> = [];
        commandButtons.forEach(({label, result}) => {
          if (!label) {
            return;
          }
          const buttonText = String(label);
          buttons.push({
            text: buttonText,
            onPress: () => {
              completeWithResult(result);
              setTimeout(() => {
                if (buttonText.toUpperCase().indexOf('QUIT') !== -1) {
                  handleExitRef.current(false);
                }
              }, 500);
            },
          });
        });

        if (!buttons.length) {
          buttons.push({
            text: t('Confirm'),
            onPress: () => {
              const fallbackIndex =
                typeof payload.DefaultIndex === 'number'
                  ? payload.DefaultIndex
                  : 0;
              completeWithResult(fallbackIndex);
            },
          });
        }

        Alert.alert(title, content, buttons, {
          cancelable: true,
          onDismiss: () => {
            if (!event.isTransaction) {
              return;
            }

            const dismissIndex =
              typeof payload.CancelIndex === 'number'
                ? payload.CancelIndex
                : typeof payload.DefaultIndex === 'number'
                ? payload.DefaultIndex
                : 0;

            // Message dialog should always complete with a Result value.
            // Defer to avoid racing with button onPress callback order on Android.
            setTimeout(() => {
              completeWithResult(dismissIndex);
            }, 0);
          },
        });

        return true;
      }

      if (event.target === SYSTEM_UI_TARGET_SHOW_VIRTUAL_KEYBOARD) {
        const payload = event.payload || {};
        openSystemKeyboardDialog(event, payload);
        return true;
      }

      return false;
    },
    [openSystemKeyboardDialog, t],
  );

  const handleStreamingMessage = React.useCallback((event: any) => {
    if (!event || typeof event.target !== 'string') {
      return false;
    }

    if (!event.target.startsWith(STREAMING_TOUCHCONTROLS_SCOPE)) {
      return false;
    }

    if (
      event.isTransaction &&
      event.completion &&
      typeof event.completion.cancel === 'function'
    ) {
      event.completion.cancel();
    }

    return true;
  }, []);

  const getStreamDestination = React.useCallback(() => {
    return route.params?.streamType === 'cloud' ? 'Cloud' : 'Home';
  }, [route.params?.streamType]);

  const finishStreamExit = React.useCallback(() => {
    setIsExiting(false);
    setLoading(false);
    Orientation.unlockAllOrientations();
    FullScreenManager.immersiveModeOff();
    navigation.navigate({
      name: getStreamDestination(),
      params: {needRefresh: true},
    });
  }, [getStreamDestination, navigation]);

  const waitStopStream = React.useCallback(async (api: any) => {
    try {
      await stopStreamWithTimeout(api);
    } catch (error) {
      log.warn('stopStream failed or timed out:', error);
    }
  }, []);

  // event
  const usbGpEventListener = React.useRef<any>(undefined);
  const sensorEventListener = React.useRef<any>(undefined);

  React.useEffect(() => {
    GamepadManager.setCurrentScreen('stream');
    const isUsbMode = route.params?.isUsbMode || false;
    const usbController = route.params?.usbController || 'Xbox360Controller';

    const _settings = getSettings();
    setSettings(_settings);
    resetGamepadState(gpState, 0);
    const coopDeviceIndexMap = new Map<number, number>();
    const coopGpStates = _settings.coop
      ? [gpState, createGamepadState(1)]
      : null;
    if (coopGpStates) {
      resetGamepadState(coopGpStates[0], 0);
      resetGamepadState(coopGpStates[1], 1);
    }

    const sweap = obj => {
      return Object.fromEntries(
        Object.entries(obj).map(([key, value]) => [value, key]),
      );
    };

    if (isUsbMode) {
      defaultMaping = XBOX_360_GAMEPAD_MAPING;
      // console.log('defaultMaping:', defaultMaping);
    }
    let gpMaping = sweap(defaultMaping);
    if (!isUsbMode && _settings.native_gamepad_maping) {
      gpMaping = sweap(_settings.native_gamepad_maping);
    }
    const isSdlKernel = !isUsbMode && _settings.gamepad_kernal === 'SDL';

    const normaliseAxis = value => {
      if (_settings.dead_zone) {
        if (Math.abs(value) < _settings.dead_zone) {
          return 0;
        }

        value = value - Math.sign(value) * _settings.dead_zone;
        value /= 1.0 - _settings.dead_zone;

        // Joystick edge compensation
        const THRESHOLD = 0.8;
        const MAX_VALUE = 1;
        const compensation = _settings.edge_compensation / 100 || 0;
        if (Math.abs(value) > THRESHOLD) {
          if (value > 0) {
            value = Math.min(value + compensation, MAX_VALUE);
          } else {
            value = Math.max(value - compensation, -MAX_VALUE);
          }
        }
        return value;
      } else {
        return value;
      }
    };

    if (portraitMode) {
      FullScreenManager.immersiveModeOff();
    } else {
      FullScreenManager.immersiveModeOn();
    }

    const stopVibrate = () => {
      GamepadManager.vibrate(10, 0, 0, 0, 0, 3);
      isRumbling.current = false;
    };

    const resolveGamepadState = (rawGamepadIndex = 0) => {
      if (!_settings.coop || !coopGpStates) {
        return gpState;
      }

      const deviceIndex =
        typeof rawGamepadIndex === 'number' ? rawGamepadIndex : -1;
      if (deviceIndex < 0) {
        return null;
      }
      if (!coopDeviceIndexMap.has(deviceIndex)) {
        if (coopDeviceIndexMap.size >= coopGpStates.length) {
          return null;
        }
        coopDeviceIndexMap.set(deviceIndex, coopDeviceIndexMap.size);
      }

      const playerIndex = coopDeviceIndexMap.get(deviceIndex);
      if (playerIndex === undefined) {
        return null;
      }
      return coopGpStates[playerIndex];
    };

    const resetButtonState = () => {
      GAMEPAD_DIGITAL_KEYS.forEach(k => {
        gpState[k] = 0;
      });
    };

    const getPressedButtons = combinedValue => {
      const pressedButtons: any = [];
      for (const [button, value] of Object.entries(XBOX_360_GAMEPAD_MAPING)) {
        // eslint-disable-next-line no-bitwise
        if ((combinedValue & value) === value) {
          pressedButtons.push(button);
        }
      }
      return pressedButtons;
    };

    const setGpState = combinedKeys => {
      GAMEPAD_DIGITAL_KEYS.forEach(k => {
        if (combinedKeys.includes(k)) {
          gpState[k] = 1;
        } else {
          gpState[k] = 0;
        }
      });
    };

    const eventEmitter = new NativeEventEmitter();
    PipManager?.setAutoPipEnabled?.(false);
    appStateSubscription.current && appStateSubscription.current.remove();
    appStateSubscription.current = AppState.addEventListener(
      'change',
      async state => {
        if (
          !portraitMode &&
          state === 'background' &&
          isConnected.current &&
          _settings.picture_in_picture
        ) {
          try {
            const enteredPip = await PipManager?.enterPipMode?.();
            if (enteredPip) {
              return;
            }
          } catch (error) {}
        }
      },
    );

    pipEventListener.current = eventEmitter.addListener(
      PICTURE_IN_PICTURE_MODE_CHANGED,
      event => {
        const nextIsInPip = !!event?.isInPictureInPictureMode;
        setIsInPictureInPicture(nextIsInPip);
        if (nextIsInPip) {
          setShowModal(false);
          setShowGamepadEditor(false);
          NativeInputDialog?.dismiss?.();
          macroSequenceTimersRef.current.forEach(timeoutId =>
            clearTimeout(timeoutId),
          );
          macroSequenceTimersRef.current = [];
          closeSystemKeyboardModal();
        }
      },
    );

    // USB Mode
    if (isUsbMode) {
      log.info('Entry usb mode');
      log.info('Usb controller: ' + usbController);
      if (usbController === DUALSENSE) {
        UsbRumbleManager.setDsController(
          16,
          124,
          16,
          0,
          0,
          0,
          0,
          0,
          _settings.left_trigger_type || 0,
          _settings.left_trigger_effects || [],
          _settings.right_trigger_type || 0,
          _settings.right_trigger_effects || [],
        );
      }
      usbGpEventListener.current = eventEmitter.addListener(
        'onGamepadReport',
        params => {
          const {
            keyCode,
            leftTrigger,
            rightTrigger,
            leftStickX,
            leftStickY,
            rightStickX,
            rightStickY,
          } = params;

          // console.log('gpMaping:', gpMaping);
          // console.log('usb keyCode:', keyCode);
          // Button
          if (keyCode !== 0) {
            const keys = getPressedButtons(keyCode);
            setGpState(keys);
          } else {
            resetButtonState();
          }

          // Trigger
          gpState.LeftTrigger = leftTrigger;
          gpState.RightTrigger = rightTrigger;

          // Joystick
          gpState.LeftThumbXAxis = normaliseAxis(leftStickX);
          gpState.LeftThumbYAxis = normaliseAxis(leftStickY);
          gpState.RightThumbXAxis = normaliseAxis(rightStickX);
          gpState.RightThumbYAxis = normaliseAxis(rightStickY);

          // Send immediately on every USB packet — rate is hardware-driven, not
          // timer-driven.  The polling_rate setting does not apply to this path.
          if (webrtcClient) {
            webrtcClient.setGamepadState(gpState);
            inputCountRef.current++;
          }
        },
      );
      // No setInterval here — USB path is event-driven (see onGamepadReport above).
    } else {
      log.info(isSdlKernel ? 'Entry SDL gamepad mode' : 'Entry normal mode');
      if (isSdlKernel) {
        Promise.resolve(
          SdlGamepadManager?.startController?.(
            _settings.dead_zone ?? 0,
            _settings.edge_compensation ?? 0,
            !!_settings.short_trigger,
            false,
          ),
        ).catch(() => {});
      }
      gpDownEventListener.current = eventEmitter.addListener(
        'onGamepadKeyDown',
        event => {
          // console.log('onGamepadKeyDown:', event);
          // e.g. {"controllerIndex": 0, "deviceId": 31, "keyCode": 100}
          const keyCode = event.keyCode;
          const keyName = gpMaping[keyCode];
          if (!keyName) {
            return;
          }
          const targetState = resolveGamepadState(event.gamepadIndex);
          if (!targetState) {
            return;
          }

          if (keyName === 'LeftTrigger' || keyName === 'RightTrigger') {
            if (_settings.short_trigger) {
              targetState[keyName] = 1;
            }
          } else {
            targetState[keyName] = 1;
          }

          if (
            keyName === 'Menu' &&
            !portraitMode &&
            !isInPictureInPicture &&
            !menuLongPressTimer.current
          ) {
            menuLongPressTriggered.current = false;
            menuLongPressTimer.current = setTimeout(() => {
              menuLongPressTimer.current = undefined;
              menuLongPressTriggered.current = true;
              targetState.Menu = 0;
              setShowModal(true);
            }, 2000);
          }
        },
      );

      gpUpEventListener.current = eventEmitter.addListener(
        'onGamepadKeyUp',
        event => {
          // console.log('onGamepadKeyUp:', event);
          const keyCode = event.keyCode;
          const keyName = gpMaping[keyCode];
          if (!keyName) {
            return;
          }
          const targetState = resolveGamepadState(event.gamepadIndex);
          if (!targetState) {
            return;
          }

          if (keyName === 'LeftTrigger' || keyName === 'RightTrigger') {
            if (_settings.short_trigger) {
              targetState[keyName] = 0;
            }
          } else {
            targetState[keyName] = 0;
          }

          if (keyName === 'Menu') {
            if (menuLongPressTimer.current) {
              clearTimeout(menuLongPressTimer.current);
              menuLongPressTimer.current = undefined;
            }
            if (menuLongPressTriggered.current) {
              targetState.Menu = 0;
              menuLongPressTriggered.current = false;
            }
          }
        },
      );

      const syncDpadState = (pressedKeys, gamepadIndex = 0) => {
        const activeKeys = new Set(pressedKeys ?? []);
        const _gpMaping = _settings.native_gamepad_maping ?? defaultMaping;
        const targetState = resolveGamepadState(gamepadIndex);
        if (!targetState) {
          return;
        }

        ['DPadUp', 'DPadDown', 'DPadLeft', 'DPadRight'].forEach(direction => {
          const keyCode = _gpMaping[direction];
          const keyName = gpMaping[keyCode];
          if (!keyName) {
            return;
          }
          targetState[keyName] = activeKeys.has(keyCode) ? 1 : 0;
        });
      };

      dpDownEventListener.current = eventEmitter.addListener(
        'onDpadKeyDown',
        event => {
          // console.log('onDpadKeyDown:', event);
          const pressedKeys = Array.isArray(event.dpadIdxList)
            ? event.dpadIdxList
            : event.dpadIdx >= 0
            ? [event.dpadIdx]
            : [];
          syncDpadState(pressedKeys, event.gamepadIndex);
        },
      );

      dpUpEventListener.current = eventEmitter.addListener(
        'onDpadKeyUp',
        event => {
          // console.log('onDpadKeyUp:', event);
          syncDpadState([], event.gamepadIndex);
        },
      );

      stickEventListener.current = eventEmitter.addListener(
        'onStickMove',
        event => {
          // console.log('onStickMove:', event);
          const targetState = resolveGamepadState(event.gamepadIndex);
          if (!targetState) {
            return;
          }

          targetState.LeftThumbXAxis = normaliseAxis(event.leftStickX);
          targetState.LeftThumbYAxis = normaliseAxis(event.leftStickY);

          if (
            Math.abs(event.rightStickX) > 0.1 ||
            Math.abs(event.rightStickY) > 0.1
          ) {
            isRightstickMoving.current = true;
          } else {
            isRightstickMoving.current = false;
          }

          targetState.RightThumbXAxis = normaliseAxis(event.rightStickX);
          targetState.RightThumbYAxis = normaliseAxis(event.rightStickY);
        },
      );

      triggerEventListener.current = eventEmitter.addListener(
        'onTrigger',
        event => {
          const targetState = resolveGamepadState(event.gamepadIndex);
          if (!targetState) {
            return;
          }

          // Notice: some controllers will emit onTrigger and onGamepadKeyDown at the same time

          if (
            !isTriggerWork.current &&
            (event.leftTrigger > 0 || event.rightTrigger > 0)
          ) {
            isTriggerWork.current = true;
          }

          if (!isTriggerWork.current) {
            return;
          }

          // Short trigger
          if (_settings.short_trigger) {
            triggerMax = _settings.dead_zone;
            if (event.leftTrigger >= triggerMax) {
              targetState.LeftTrigger = 1;
            } else {
              setTimeout(() => {
                targetState.LeftTrigger = 0;
              }, 16);
            }
          } else {
            // Line trigger
            if (event.leftTrigger >= 0.05) {
              targetState.LeftTrigger = event.leftTrigger;
            } else {
              setTimeout(() => {
                targetState.LeftTrigger = 0;
              }, 16);
            }
          }

          // Short trigger
          if (_settings.short_trigger) {
            triggerMax = _settings.dead_zone;
            if (event.rightTrigger >= triggerMax) {
              targetState.RightTrigger = 1;
            } else {
              setTimeout(() => {
                targetState.RightTrigger = 0;
              }, 16);
            }
          } else {
            // Line trigger
            if (event.rightTrigger >= 0.05) {
              targetState.RightTrigger = event.rightTrigger;
            } else {
              setTimeout(() => {
                targetState.RightTrigger = 0;
              }, 16);
            }
          }
        },
      );

      // Native Android InputDevice path — timer is REQUIRED here.
      // Android fires input events only on change; without this interval a held
      // stick position stops being sent the moment it stops moving, causing the
      // cloud server to snap it back to centre.  polling_rate controls this rate.
      timer.current = setInterval(() => {
        if (webrtcClient) {
          if (_settings.coop && coopGpStates) {
            webrtcClient.setGamepadState(coopGpStates);
          } else {
            webrtcClient.setGamepadState(gpState);
            inputCountRef.current++;
          }
        }
      }, 1000 / _settings.polling_rate);
    }

    // Sensor
    if (_settings.sensor) {
      const sensorManager =
        _settings.sensor === 2 ? GamepadSensorModule : SensorModule;

      sensorManager.startSensor(
        _settings.sensor_sensitivity_x,
        _settings.sensor_sensitivity_y,
      );

      sensorEventListener.current = eventEmitter.addListener(
        'SensorData',
        params => {
          const {x, y} = params;

          let stickX: any = x / 32767;
          let stickY: any = y / 32767;

          // gyroscope only work when Rightstick not moving
          if (!isRightstickMoving.current) {
            const scaleX =
              _settings.sensor_sensitivity_x > 10000
                ? _settings.sensor_sensitivity_x / 10000
                : 1;

            const scaleY =
              _settings.sensor_sensitivity_y > 10000
                ? _settings.sensor_sensitivity_y / 10000
                : 1;

            switch (_settings.sensor_invert) {
              case 1: // x
                stickX = -stickX;
                break;
              case 2: // y
                stickY = -stickY;
                break;
              case 3: // All
                stickX = -stickX;
                stickY = -stickY;
                break;
              case 4: // x <-> y
                const temp = stickX;
                stickX = stickY;
                stickY = temp;
                break;
              default:
                break;
            }
            // gyroscope only work when LT button press
            if (_settings.sensor_type === 1) {
              if (gpState.LeftTrigger >= _settings.dead_zone) {
                gpState.RightThumbXAxis = stickX.toFixed(3) * scaleX;
                gpState.RightThumbYAxis = stickY.toFixed(3) * scaleY;
              } else {
                gpState.RightThumbXAxis = 0;
                gpState.RightThumbYAxis = 0;
              }
            } else if (_settings.sensor_type === 2) {
              // LB
              if (gpState.LeftShoulder > 0) {
                gpState.RightThumbXAxis = stickX.toFixed(3) * scaleX;
                gpState.RightThumbYAxis = stickY.toFixed(3) * scaleY;
              } else {
                gpState.RightThumbXAxis = 0;
                gpState.RightThumbYAxis = 0;
              }
            } else if (_settings.sensor_type === 3) {
              // LT/LB
              if (
                gpState.LeftTrigger >= _settings.dead_zone ||
                gpState.LeftShoulder > 0
              ) {
                gpState.RightThumbXAxis = stickX.toFixed(3) * scaleX;
                gpState.RightThumbYAxis = stickY.toFixed(3) * scaleY;
              } else {
                gpState.RightThumbXAxis = 0;
                gpState.RightThumbYAxis = 0;
              }
            } else if (_settings.sensor_type === 4) {
              // Global
              gpState.RightThumbXAxis = stickX.toFixed(3) * scaleX;
              gpState.RightThumbYAxis = stickY.toFixed(3) * scaleY;
            }
          }
        },
      );
    }

    // Back action
    const beforeRemoveListener = navigation.addListener('beforeRemove', e => {
      stopVibrate();
      if (portraitMode && e.data.action.type === 'GO_BACK') {
        e.preventDefault();
        Alert.alert(t('Warning'), t('Exit stream?'), [
          {
            text: t('Cancel'),
            style: 'cancel',
          },
          {
            text: t('Confirm'),
            style: 'destructive',
            onPress: async () => {
              const _streamApi =
                route.params?.streamType === 'cloud'
                  ? xCloudApiRef.current
                  : xHomeApiRef.current;
              isRequestExit.current = true;
              setLoading(true);
              setLoadingText(t('Disconnecting...'));
              setIsExiting(true);
              webrtcClient && webrtcClient.close();
              Orientation.unlockAllOrientations();
              await waitStopStream(_streamApi);
              finishStreamExit();
            },
          },
        ]);
        return;
      }
      if (Platform.isTV) {
        if (e.data.action.type !== 'GO_BACK') {
          navigation.dispatch(e.data.action);
        } else {
          // Exit directly in Android TV
          const _streamApi =
            route.params?.streamType === 'cloud'
              ? xCloudApiRef.current
              : xHomeApiRef.current;
          setLoading(true);
          setIsExiting(true);
          waitStopStream(_streamApi).then(finishStreamExit);
        }
      } else {
        if (e.data.action.type !== 'GO_BACK') {
          navigation.dispatch(e.data.action);
        } else {
          e.preventDefault();

          // Show confirm modal
          setShowModal(true);
          GamepadManager.setCurrentScreen('');
        }
      }
    });

    if (route.params?.sessionId) {
      log.info('Stream screen receive sessionId:', route.params?.sessionId);
    }
    if (route.params?.streamType) {
      log.info('Stream screen receive streamType:', route.params?.streamType);
    }

    if (!streamApi) {
      if (route.params?.streamType === 'cloud') {
        if (streamingTokens.xCloudToken) {
          const _xCloudApi = new XcloudApi(
            streamingTokens.xCloudToken.getDefaultRegion().baseUri,
            streamingTokens.xCloudToken.data.gsToken,
            'cloud',
            authentication,
          );
          setStreamApi(_xCloudApi);
          xCloudApiRef.current = _xCloudApi;
        }
      } else {
        if (streamingTokens.xHomeToken) {
          const _xHomeApi = new XcloudApi(
            streamingTokens.xHomeToken.getDefaultRegion().baseUri,
            streamingTokens.xHomeToken.data.gsToken,
            'home',
            authentication,
          );
          setStreamApi(_xHomeApi);
          xHomeApiRef.current = _xHomeApi;
        }
      }
    }

    if (streamApi && webrtcClient === undefined) {
      setWebrtcClient(new webRTCClient());
    }

    if (streamApi && webrtcClient !== undefined) {
      webrtcClient.init();

      remoteStream.current = new MediaStream(undefined);

      webrtcClient.setPollRate(_settings.polling_rate);
      webrtcClient.setMaxTouchPoints(
        Platform.isTV ? 0 : _settings.native_touch ? 10 : 0,
      );
      webrtcClient.setSupportedSystemUis(supportedSystemUis);
      webrtcClient.setSystemUiHandler(handleSystemUiEvent);
      webrtcClient.setMessageHandler(handleStreamingMessage);

      if (_settings.coop) {
        webrtcClient.setCoop();
      }

      webrtcClient.setTrackHandler(event => {
        const track = event.track;
        if (!remoteStream.current) {
          remoteStream.current = new MediaStream();
        }
        remoteStream.current.addTrack(track, remoteStream.current);
      });

      webrtcClient.setSdpHandler((client, offer) => {
        streamApi
          .sendChatSdp(offer)
          .then(sdpResponse => {
            log.info('sendChatSdp.exchangeResponse:', sdpResponse);
            const sdpDetails = JSON.parse(sdpResponse.exchangeResponse);

            webrtcClient.setRemoteOffer(sdpDetails.sdp);
          })
          .catch(error => {
            console.log('ChatSDP Exchange error:', error);
          });
      });

      webrtcClient.setConnectedHandler(state => {
        if (state === CONNECTED) {
          // Connected
          if (!isConnected.current) {
            ToastAndroid.show(t('Connected'), ToastAndroid.SHORT);

            if (_settings.coop) {
              setTimeout(() => {
                ToastAndroid.show(t('CoopTips'), ToastAndroid.SHORT);
              }, 3000);
            }
          }
          setLoadingText(`${t(CONNECTED)}`);
          setLoading(false);
          isConnected.current = true;
          PipManager?.setAutoPipEnabled?.(
            !portraitMode && !!_settings.picture_in_picture,
          );

          // Alway show virtual gamepad
          if (portraitMode || _settings.show_virtual_gamead) {
            setShowVirtualGamepad(true);
          }

          // Alway show performance
          if (!portraitMode && _settings.show_performance) {
            setShowPerformance(true);
          }

          setRemote(remoteStream.current.toURL());

          // [BARBS] addProcessedFrame was called here every 10s with entirely hardcoded
          // timing values (firstFramePacketArrivalTimeMs: 9954.2, etc.). Sending fake
          // telemetry to the server is worse than sending nothing — removed entirely.
          // frameTimer ref is kept for cleanup safety but no longer started.

          // Start keepalive loop
          if (!keepaliveInterval.current) {
            const keepaliveIntervalMs =
              streamApi?.getKeepaliveIntervalMs?.() ?? 20 * 1000;
            let keepaliveFailures = 0;
            keepaliveInterval.current = setInterval(() => {
              streamApi
                .sendKeepalive()
                .then(result => {
                  keepaliveFailures = 0;
                  log.info('StartStream keepalive:', JSON.stringify(result));
                })
                .catch(error => {
                  keepaliveFailures += 1;
                  log.error(
                    'Failed to send keepalive. Error details:\n',
                    JSON.stringify(error),
                  );
                  if (keepaliveFailures >= 3) {
                    handleRemoteStreamEndRef.current();
                  }
                });
            }, keepaliveIntervalMs);
          }

          if (!audioRumbleTimer.current && _settings.enable_audio_rumble) {
            let lastRumbleAt = 0;
            audioRumbleTimer.current = setInterval(() => {
              webrtcClient.getAudioVolume().then(vol => {
                if (vol >= _settings.audio_rumble_threshold) {
                  const now = Date.now();
                  // Minimum 100ms between vibrations — prevents continuous buzz
                  // when audio stays above threshold across multiple 16ms ticks.
                  if (now - lastRumbleAt >= 100) {
                    lastRumbleAt = now;
                    GamepadManager.vibrate(
                      30,
                      10,
                      0,
                      0,
                      0,
                      _settings.rumble_intensity || 3,
                    );
                  }
                }
              });
            }, 16);
          }
        } else if (state === CLOSED) {
          if (isRequestExit.current) {
            return;
          }
          if (connectStateRef.current !== CONNECTED) {
            return;
          }
          handleRemoteStreamEndRef.current();
        } else if (state === FAILED) {
          if (isRequestExit.current) {
            return;
          }
          if (isConnected.current || connectStateRef.current === CONNECTED) {
            handleRemoteStreamEndRef.current();
          } else {
            Alert.alert(t('Warning'), t('NAT failed'), [
              {
                text: t('Confirm'),
                style: 'default',
                onPress: () => {
                  exit();
                },
              },
            ]);
          }
        }

        // Toggle microphone
        setConnectState(state);
        connectStateRef.current = state;
      });

      // [OURS] vibration_mode is NOT read here. This handler always routes to USB (if isUsbMode)
      // or GamepadManager.vibrate() (native Android vibrator API) regardless of the user's
      // vibration_mode setting. vibration_mode only affects the Web render path (Stream.tsx).
      // Wiring vibration_mode here is deferred to Phase 2 (force_rumble feature work).
      webrtcClient.setRumbleHandler(rumbleData => {
        if (!_settings.vibration) {
          return;
        }
        // console.log('rumbleData:', rumbleData);
        if (isUsbMode) {
          // console.log('isUsbMode:', isUsbMode);
          if (route.params?.usbController === DUALSENSE) {
            let weakMagnitude = rumbleData.weakMagnitude * 255;
            let strongMagnitude = rumbleData.strongMagnitude * 255;
            if (weakMagnitude > 255) {
              weakMagnitude = 255;
            }
            if (strongMagnitude > 255) {
              strongMagnitude = 255;
            }
            UsbRumbleManager.setDsController(
              16,
              124,
              16,
              0,
              0,
              0,
              strongMagnitude, // left motor
              weakMagnitude, // right motor
              _settings.left_trigger_type || 0,
              _settings.left_trigger_effects || [],
              _settings.right_trigger_type || 0,
              _settings.right_trigger_effects || [],
            );
          } else {
            // [OURS] SCALING NOTE: values are multiplied by 32767 here, then Java shifts
            // right by 8 (Xbox 360) or 9 (Xbox One) bits before putting into the USB packet.
            // Xbox One path: anything below ~512 (1.6% of max) becomes zero after >> 9.
            // Gentle haptics from cloud games may be silently dropped on Xbox One class controllers.
            // See XboxOneController.sendRumblePacket() for the shift — do not change here
            // without changing there too, and testing with real game rumble events.
            let weakMagnitude = rumbleData.weakMagnitude * 32767;
            let strongMagnitude = rumbleData.strongMagnitude * 32767;
            let leftTrigger = rumbleData.leftTrigger * 32767;
            let rightTrigger = rumbleData.rightTrigger * 32767;
            if (weakMagnitude > 32767) {
              weakMagnitude = 32767;
            }
            if (strongMagnitude > 32767) {
              strongMagnitude = 32767;
            }
            if (leftTrigger > 32767) {
              leftTrigger = 32767;
            }
            if (rightTrigger > 32767) {
              rightTrigger = 32767;
            }
            if (weakMagnitude > 0 || strongMagnitude > 0) {
              if (leftTrigger > 0 || rightTrigger > 0) {
                UsbRumbleManager.rumbleTriggers(leftTrigger, rightTrigger);
              } else {
                UsbRumbleManager.rumbleTriggers(0, 0);
              }
            } else {
              UsbRumbleManager.rumbleTriggers(0, 0);
            }
            UsbRumbleManager.rumble(weakMagnitude, strongMagnitude);

            if (rumbleData.duration < 20) {
              setTimeout(() => {
                UsbRumbleManager.rumble(0, 0);
                UsbRumbleManager.rumbleTriggers(0, 0);
              }, 300);
            }
          }
        } else {
          // Native android rumble
          let weakMagnitude = rumbleData.weakMagnitude * 100;
          let strongMagnitude = rumbleData.strongMagnitude * 100;
          let leftTrigger = rumbleData.leftTrigger * 100;
          let rightTrigger = rumbleData.rightTrigger * 100;
          const duration = Math.max(
            0,
            Math.min(10000, Math.floor(rumbleData.duration || 0)),
          );
          if (weakMagnitude > 100) {
            weakMagnitude = 100;
          }
          if (strongMagnitude > 100) {
            strongMagnitude = 100;
          }
          if (leftTrigger > 100) {
            leftTrigger = 100;
          }
          if (rightTrigger > 100) {
            rightTrigger = 100;
          }

          const shouldStop =
            weakMagnitude <= 0 &&
            strongMagnitude <= 0 &&
            leftTrigger <= 0 &&
            rightTrigger <= 0;
          if (shouldStop) {
            isRumbling.current = false;
            GamepadManager.vibrate(
              0,
              0,
              0,
              0,
              0,
              _settings.rumble_intensity || 3,
            );
            return;
          }

          isRumbling.current = true;
          GamepadManager.vibrate(
            duration > 0 ? duration : 30,
            weakMagnitude,
            strongMagnitude,
            leftTrigger,
            rightTrigger,
            _settings.rumble_intensity || 3,
          );
        }
      });

      const exit = async () => {
        setLoading(false);
        webrtcClient && webrtcClient.close();
        await waitStopStream(streamApi);
        finishStreamExit();
      };

      const handleRemoteStreamEnd = async () => {
        if (isRequestExit.current) {
          return;
        }
        if (!isConnected.current && connectStateRef.current !== CONNECTED) {
          return;
        }
        isRequestExit.current = true;
        setRemote('');
        setShowPerformance(false);
        setShowVirtualGamepad(false);
        ToastAndroid.show(t('Streaming is closed'), ToastAndroid.LONG);
        setLoading(true);
        setLoadingText(t('Disconnecting...'));
        await exit();
      };
      handleRemoteStreamEndRef.current = handleRemoteStreamEnd;

      webrtcClient.setRemoteDisconnectHandler(() => {
        handleRemoteStreamEndRef.current();
      });

      setLoading(true);
      setLoadingText(`${t('Connecting...')}`);

      // [BARBS] Android WebRTC only advertises H264 Constrained Baseline in capabilities,
      // but the hardware decoder handles Main. Rewrite the existing H264 fmtp in-place
      // when H264-Main is selected — same payload ID, Xbox honors it, decoder works.
      // Xbox remote play does not encode H264 High; AV1/H265 not available on native path.
      const buildCodecOffer = (sdp: string): string => {
        if (!sdp || !_settings.codec) {
          return sdp;
        }

        const profileByCodec: Record<string, string> = {
          'video/H264-42e': '4d002a',
          'video/H264-420': '42e01f',
          'video/H264-low': '42001f',
        };
        const profile = profileByCodec[_settings.codec];
        if (!profile) {
          return sdp;
        }

        const lines = sdp.split('\r\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].startsWith('a=fmtp:') && lines[i].includes('profile-level-id=')) {
            lines[i] = lines[i].replace(
              /profile-level-id=[0-9a-fA-F]{6}/,
              `profile-level-id=${profile}`,
            );
            break;
          }
        }
        return lines.join('\r\n');
      };

      streamApi
        .startSession(route.params?.sessionId, _settings.resolution)
        .then(() => {
          setLoadingText(
            `${t('Configuration obtained successfully, initiating offer...')}`,
          );
          webrtcClient.createOffer().then(offer => {
            offer.sdp = buildCodecOffer(offer.sdp);

            // Inject b=AS: bandwidth hint into video section when custom bitrate is set.
            // Only meaningful for xHome (console is a real WebRTC peer that may honor it).
            // xCloud server-side encoders may ignore it, but sending it is harmless.
            const isCloud = route.params?.streamType === 'cloud';
            const bitrateMode = isCloud
              ? _settings.xcloud_bitrate_mode
              : _settings.xhome_bitrate_mode;
            const bitrateValue = isCloud
              ? Number(_settings.xcloud_bitrate)
              : Number(_settings.xhome_bitrate);

            if (bitrateMode === 'custom' && bitrateValue > 0) {
              // Insert b=AS:<kbps> immediately after the m=video line.
              // Xbox console (xHome) is a real WebRTC peer and may honor this hint.
              const kbps = Math.round(bitrateValue * 1000);
              offer.sdp = offer.sdp.replace(
                /(m=video[^\r\n]*\r\n)/,
                `$1b=AS:${kbps}\r\n`,
              );
            }

            streamApi
              .sendSDPOffer(offer)
              .then(sdpResponse => {
                setLoadingText(
                  `${t('Remote offer retrieved successfully...')}`,
                );
                log.info('sdpResponse.exchangeResponse:', sdpResponse);
                const sdpDetails = JSON.parse(sdpResponse.exchangeResponse);
                webrtcClient.setRemoteOffer(sdpDetails.sdp).then(() => {
                  // Parse the negotiated video codec from the server's SDP answer.
                  // The first payload ID on the m=video line is what was actually selected.
                  (() => {
                    const answerSdp: string = sdpDetails.sdp;
                    const mVideoLine = answerSdp.split('\r\n').find((l: string) => l.startsWith('m=video'));
                    if (mVideoLine) {
                      const firstId = mVideoLine.trim().split(' ')[3];
                      if (firstId) {
                        const rtpmap = answerSdp.match(new RegExp(`a=rtpmap:${firstId}\\s+([^/]+)/`));
                        if (rtpmap) {
                          const name = rtpmap[1].toUpperCase();
                          if (name === 'H264') {
                            const fmtp = answerSdp.match(new RegExp(`a=fmtp:${firstId}.*profile-level-id=([0-9a-f]{6})`));
                            if (fmtp) {
                              const p = fmtp[1].toLowerCase();
                              if (p.startsWith('64')) { setNegotiatedCodec('H264-High'); }
                              else if (p.startsWith('4d')) { setNegotiatedCodec('H264-Main'); }
                              else if (p.startsWith('42e')) { setNegotiatedCodec('H264-Constrained'); }
                              else if (p.startsWith('420')) { setNegotiatedCodec('H264-Baseline'); }
                              else { setNegotiatedCodec('H264'); }
                            } else { setNegotiatedCodec('H264'); }
                          } else {
                            setNegotiatedCodec(name);
                          }
                        }
                      }
                    }
                  })();
                  setLoadingText(`${t('Ready to send ICE...')}`);
                  const iceCandidates = webrtcClient.getIceCandidates();
                  streamApi
                    .sendICECandidates(iceCandidates)
                    .then(iceDetails => {
                      log.info(
                        'Client - ICE iceDetails:',
                        JSON.stringify(iceDetails),
                      );
                      webrtcClient.setIceCandidates(iceDetails);
                      setLoadingText(`${t('Exchange ICE successfully...')}`);
                    })
                    .catch(e => {
                      Alert.alert(
                        t('Warning'),
                        '[sendICECandidates] fail:' + e,
                        [
                          {
                            text: t('Confirm'),
                            style: 'default',
                            onPress: () => {
                              exit();
                            },
                          },
                        ],
                      );
                    });
                });
              })
              .catch(e => {
                Alert.alert(t('Warning'), '[sendSDPOffer] fail:' + e, [
                  {
                    text: t('Confirm'),
                    style: 'default',
                    onPress: () => {
                      exit();
                    },
                  },
                ]);
              });
          });
        })
        .catch(e => {
          if (e !== '') {
            let msg = '';
            if (typeof e === 'string') {
              if (e.includes('WaitingForServerToRegister')) {
                if (e.includes('disabled streaming')) {
                  msg = '[StartSession] Fail:' + t('DisabledStreamingErr') + e;
                } else {
                  msg =
                    '[StartSession] Fail:' +
                    t('WaitingForServerToRegister') +
                    e;
                }
              } else if (e.includes('xboxstreaminghelper.cpp')) {
                msg = '[StartSession] Fail:' + t('XboxstreaminghelperErr') + e;
              } else {
                msg = '[StartSession] Fail:' + e;
              }
            } else {
              if (e.message?.indexOf('400') > -1) {
                const error =
                  route.params?.streamType === 'cloud'
                    ? t('noAllow')
                    : t('homeNoAllow');
                msg =
                  `[StartSession](${
                    route.params?.streamType === 'cloud' ? 'Cloud' : 'Home'
                  }) - (${route.params?.sessionId}) Fail:` + error;
              } else {
                msg =
                  `[StartSession](${
                    route.params?.streamType === 'cloud' ? 'Cloud' : 'Home'
                  }) - (${route.params?.sessionId}) Fail:` + e;
              }
            }
            Alert.alert(t('Warning'), msg, [
              {
                text: t('Confirm'),
                style: 'default',
                onPress: () => {
                  Orientation.unlockAllOrientations();
                  const dest =
                    route.params?.streamType === 'cloud' ? 'Cloud' : 'Home';
                  navigation.navigate(dest);
                },
              },
            ]);
          }
        });
    }

    return () => {
      beforeRemoveListener();
      FullScreenManager.immersiveModeOff();
      stopVibrate();
      webrtcClient?.setRemoteDisconnectHandler?.(null);
      webrtcClient && webrtcClient.close();
      usbGpEventListener.current && usbGpEventListener.current.remove();
      gpDownEventListener.current && gpDownEventListener.current.remove();
      gpUpEventListener.current && gpUpEventListener.current.remove();
      dpDownEventListener.current && dpDownEventListener.current.remove();
      dpUpEventListener.current && dpUpEventListener.current.remove();
      stickEventListener.current && stickEventListener.current.remove();
      triggerEventListener.current && triggerEventListener.current.remove();
      sensorEventListener.current && sensorEventListener.current.remove();
      appStateSubscription.current && appStateSubscription.current.remove();
      pipEventListener.current && pipEventListener.current.remove();
      PipManager?.setAutoPipEnabled?.(false);
      if (timer.current) {
        clearInterval(timer.current);
        timer.current = null;
      }
      if (menuLongPressTimer.current) {
        clearTimeout(menuLongPressTimer.current);
        menuLongPressTimer.current = null;
      }
      if (frameTimer.current) {
        clearInterval(frameTimer.current);
        frameTimer.current = null;
      }
      if (keepaliveInterval.current) {
        clearInterval(keepaliveInterval.current);
        keepaliveInterval.current = null;
      }
      if (performanceInterval.current) {
        clearInterval(performanceInterval.current);
        performanceInterval.current = null;
      }
      if (audioRumbleTimer.current) {
        clearInterval(audioRumbleTimer.current);
        audioRumbleTimer.current = null;
      }
      macroSequenceTimersRef.current.forEach(timeoutId =>
        clearTimeout(timeoutId),
      );
      macroSequenceTimersRef.current = [];
      GamepadManager.setCurrentScreen('');
      SdlGamepadManager?.stopController?.();
      SensorModule.stopSensor();
      GamepadSensorModule.stopSensor();
      closeSystemKeyboardModal();
    };
  }, [
    t,
    route.params?.sessionId,
    route.params?.streamType,
    route.params?.isUsbMode,
    route.params?.usbController,
    webrtcClient,
    streamApi,
    streamingTokens,
    navigation,
    authentication,
    handleSystemUiEvent,
    handleStreamingMessage,
    closeSystemKeyboardModal,
    finishStreamExit,
    waitStopStream,
    supportedSystemUis,
    portraitMode,
    isInPictureInPicture,
  ]);

  React.useEffect(() => {
    if (
      connectState !== CONNECTED ||
      !showPerformance ||
      !webrtcClient ||
      typeof webrtcClient.getStreamState !== 'function'
    ) {
      if (performanceInterval.current) {
        clearInterval(performanceInterval.current);
        performanceInterval.current = null;
      }
      return;
    }

    const updatePerformance = () => {
      webrtcClient
        .getStreamState()
        .then(res => {
          setPerformance(res);
          // Parse RTT — may be a number or a string like "20" or "20ms"
          const rtt = parseFloat(String(res?.rtt));
          if (rtt > 0) {
            const oneWay = rtt / 2;
            setInputOptimal(Math.round((1000 / oneWay) * 2));
          }
        })
        .catch(() => {});
      // Sample input sends per second alongside WebRTC stats
      setInputRate(inputCountRef.current);
      inputCountRef.current = 0;
    };

    updatePerformance();
    performanceInterval.current = setInterval(updatePerformance, 1000);

    return () => {
      if (performanceInterval.current) {
        clearInterval(performanceInterval.current);
        performanceInterval.current = null;
      }
    };
  }, [connectState, showPerformance, webrtcClient]);

  const handlePowerOff = React.useCallback(async () => {
    const webApi = new WebApi(webToken);
    const powerOffRes = await webApi.powerOff(route.params?.sessionId);
    console.log('powerOff:', powerOffRes);
  }, [route.params?.sessionId, webToken]);

  const handleSendMessage = React.useCallback(
    async (rawMessage: string) => {
      const webApi = new WebApi(webToken);
      setMessageSending(true);
      let text = rawMessage.trim();
      if (text.length > 100) {
        text = text.substring(0, 100);
      }
      try {
        await webApi.sendText(route.params?.sessionId, text);
        ToastAndroid.show(t('Sended'), ToastAndroid.SHORT);
      } catch (e) {}
      setMessageSending(false);
    },
    [route.params?.sessionId, t, webToken],
  );

  const openSendTextDialog = React.useCallback(async () => {
    if (messageSending) {
      return;
    }

    const result = await showNativeInputDialog({
      title: t('Send text'),
      hint: t('Text'),
      text: '',
      maxLength: 100,
      confirmText: t('Send'),
      cancelText: t('Cancel'),
    });

    if (result?.action === 'confirm') {
      await handleSendMessage(result.text || '');
    }
  }, [handleSendMessage, messageSending, showNativeInputDialog, t]);

  const handleExit = React.useCallback(
    async (off = false) => {
      setLoading(true);
      setLoadingText(t('Disconnecting...'));
      if (isExiting) {
        return;
      }
      setIsExiting(true);
      webrtcClient && webrtcClient.close();
      await waitStopStream(streamApi);
      if (off) {
        handlePowerOff();
      }
      finishStreamExit();
    },
    [
      finishStreamExit,
      handlePowerOff,
      isExiting,
      streamApi,
      t,
      waitStopStream,
      webrtcClient,
    ],
  );
  handleExitRef.current = handleExit;

  const handleCloseModal = React.useCallback(() => {
    setShowModal(false);
    GamepadManager.setCurrentScreen('stream');

    if (!isConnected.current) {
      setLoading(true);
    }
  }, []);

  const clearMacroTimers = React.useCallback(() => {
    macroSequenceTimersRef.current.forEach(timeoutId =>
      clearTimeout(timeoutId),
    );
    macroSequenceTimersRef.current = [];
    isMacroLoopRunningRef.current = false;
    Array.from(activeMacroButtonsRef.current).forEach(button => {
      gpState[button] = 0;
    });
    activeMacroButtonsRef.current.clear();
    Array.from(activeMacroSticksRef.current).forEach(stick => {
      if (stick === 'right') {
        gpState.RightThumbXAxis = 0;
        gpState.RightThumbYAxis = 0;
      } else {
        gpState.LeftThumbXAxis = 0;
        gpState.LeftThumbYAxis = 0;
      }
    });
    activeMacroSticksRef.current.clear();
  }, []);

  const runMacroSteps = (rawSteps: any) => {
    const allowedButtons = new Set<string>(VIRTUAL_MACRO_ALLOWED_BUTTONS);
    const steps = normalizeMacroSteps(
      rawSteps,
      DEFAULT_VIRTUAL_MACRO_SHORT_STEPS,
    );
    let accumulatedDelay = 0;

    const schedule = (delay: number, fn: () => void) => {
      const timeoutId = setTimeout(() => {
        fn();
        macroSequenceTimersRef.current = macroSequenceTimersRef.current.filter(
          item => item !== timeoutId,
        );
      }, delay);
      macroSequenceTimersRef.current.push(timeoutId);
    };

    steps.forEach((step: any) => {
      const duration = Math.max(30, Number(step.durationMs) || 80);
      const waitAfter = Math.max(0, Number(step.waitAfterMs) || 0);

      if (step.type === 'stick') {
        const stick = step.stick === 'right' ? 'right' : 'left';
        const x = Math.max(-1, Math.min(1, Number(step.x) || 0));
        const y = Math.max(-1, Math.min(1, Number(step.y) || 0));

        schedule(accumulatedDelay, () => {
          activeMacroSticksRef.current.add(stick);
          if (stick === 'right') {
            gpState.RightThumbXAxis = x;
            gpState.RightThumbYAxis = y;
          } else {
            gpState.LeftThumbXAxis = x;
            gpState.LeftThumbYAxis = y;
          }
        });
        schedule(accumulatedDelay + duration, () => {
          activeMacroSticksRef.current.delete(stick);
          if (stick === 'right') {
            gpState.RightThumbXAxis = 0;
            gpState.RightThumbYAxis = 0;
          } else {
            gpState.LeftThumbXAxis = 0;
            gpState.LeftThumbYAxis = 0;
          }
        });
        accumulatedDelay += duration + waitAfter;
        return;
      }

      const stepButtons = Array.isArray(step?.buttons)
        ? step.buttons.filter((button: string) => allowedButtons.has(button))
        : [];

      if (!stepButtons.length) {
        return;
      }

      schedule(accumulatedDelay, () => {
        stepButtons.forEach((button: string) => {
          activeMacroButtonsRef.current.add(button);
          gpState[button] = 1;
        });
      });
      schedule(accumulatedDelay + duration, () => {
        stepButtons.forEach((button: string) => {
          activeMacroButtonsRef.current.delete(button);
          gpState[button] = 0;
        });
      });
      accumulatedDelay += duration + waitAfter;
    });

    return accumulatedDelay;
  };

  const handleMacroPressIn = () => {
    const shortSteps = Array.isArray(settings.virtual_macro_short_press_steps)
      ? settings.virtual_macro_short_press_steps
      : [];
    const longSteps = Array.isArray(settings.virtual_macro_long_press_steps)
      ? settings.virtual_macro_long_press_steps
      : [];
    const rawSteps = shortSteps.length ? shortSteps : longSteps;
    if (settings.virtual_macro_loop_enabled) {
      if (isMacroLoopRunningRef.current) {
        clearMacroTimers();
        return;
      }

      clearMacroTimers();
      isMacroLoopRunningRef.current = true;
      const interval = normalizeMacroLoopIntervalMs(
        settings.virtual_macro_loop_interval_ms,
      );
      const runLoop = () => {
        if (!isMacroLoopRunningRef.current) {
          return;
        }
        const totalDuration = runMacroSteps(rawSteps);
        if (!totalDuration) {
          clearMacroTimers();
          return;
        }
        const delay = Math.max(30, totalDuration + interval);
        const timeoutId = setTimeout(() => {
          macroSequenceTimersRef.current =
            macroSequenceTimersRef.current.filter(item => item !== timeoutId);
          runLoop();
        }, delay);
        macroSequenceTimersRef.current.push(timeoutId);
      };
      runLoop();
      return;
    }

    clearMacroTimers();
    runMacroSteps(rawSteps);

    if (settings.vibration) {
      Vibration.vibrate(20);
    }
  };

  const handleMacroPressOut = () => {};

  // Virtual gamepad press start
  const handleButtonPressIn = name => {
    if (name === VIRTUAL_MACRO_BUTTON_NAME) {
      handleMacroPressIn();
      return;
    }

    // Hold button
    const hold_buttons = settings.hold_buttons || [];
    if (hold_buttons.includes(name)) {
      gpState[name] = gpState[name] === 1 ? 0 : 1;
      return;
    }
    gpState[name] = 1;

    if (settings.vibration) {
      Vibration.vibrate(30);
    }
  };

  // Virtual gamepad press end
  const handleButtonPressOut = name => {
    if (name === VIRTUAL_MACRO_BUTTON_NAME) {
      handleMacroPressOut();
      return;
    }

    // Hold button
    const hold_buttons = settings.hold_buttons || [];
    if (hold_buttons.includes(name)) {
      return;
    }
    setTimeout(() => {
      gpState[name] = 0;
    }, 50);
  };

  // Virtual gamepad stick move
  const handleStickMove = (id, data) => {
    // console.log('handleStickMove:', id, data);
    let leveledX: any = data.x;
    let leveledY: any = data.y;

    if (typeof leveledX === 'number') {
      leveledX = leveledX.toFixed(2);
    }
    if (typeof leveledY === 'number') {
      leveledY = leveledY.toFixed(2);
    }

    if (id === 'right') {
      if (Math.abs(leveledX) > 0 || Math.abs(leveledY) > 0) {
        isRightstickMoving.current = true;
      } else {
        isRightstickMoving.current = false;
      }
      gpState.RightThumbXAxis = Number(leveledX);
      gpState.RightThumbYAxis = Number(leveledY);
    } else {
      gpState.LeftThumbXAxis = Number(leveledX);
      gpState.LeftThumbYAxis = Number(leveledY);
    }
  };

  const requestExit = React.useCallback(
    (off = false) => {
      clearMacroTimers();
      isRequestExit.current = true;
      setShowPerformance(false);
      setShowVirtualGamepad(false);
      webrtcClient && webrtcClient.close();
      setShowModal(false);
      if (settings.sensor) {
        SensorModule.stopSensor();
        GamepadSensorModule.stopSensor();
      }
      handleExit(off);
    },
    [clearMacroTimers, handleExit, settings.sensor, webrtcClient],
  );

  const handleToggleMic = React.useCallback(async () => {
    if (!webrtcClient) {
      return;
    }

    const chatChannel = webrtcClient.getChannelProcessor('chat');

    if (chatChannel.isPaused === true) {
      const started = await chatChannel.startMic();
      setOpenMicro(Boolean(started));

      if (!started) {
        Alert.alert(
          t('Warning'),
          'Failed to open microphone. Please check microphone permission.',
        );
      }
    } else {
      chatChannel.stopMic();
      setOpenMicro(false);
    }

    handleCloseModal();
  }, [handleCloseModal, t, webrtcClient]);

  const getActiveProfileName = React.useCallback(() => {
    return settings.custom_virtual_gamepad || LIVE_GAMEPAD_PROFILE;
  }, [settings.custom_virtual_gamepad]);

  const handleOpenGamepadEditor = React.useCallback(() => {
    setEditorProfile(getActiveProfileName());
    setShowGamepadEditor(true);
  }, [getActiveProfileName]);

  const handleSaveGamepadLayout = (layout: ButtonConfig[]) => {
    const profileName = editorProfile || getActiveProfileName();
    saveGamepadLayout(profileName, layout);
    if (!settings.custom_virtual_gamepad) {
      settings.custom_virtual_gamepad = profileName;
    }
    saveSettings(settings);
    setSettings({...settings});
    setGamepadLayoutVersion(prev => prev + 1);
    setShowVirtualGamepad(true);
    setShowGamepadEditor(false);
  };

  const savePortraitGamepadLayout = React.useCallback(
    (layout: PortraitGamepadControl[]) => {
      const nextSettings = {
        ...getSettings(),
        native_portrait_gamepad_layout: layout,
      };
      saveSettings(nextSettings);
      setSettings(nextSettings);
    },
    [],
  );

  const resetPortraitGamepadLayout = React.useCallback(() => {
    const nextSettings = {
      ...getSettings(),
      native_portrait_gamepad_layout: [],
    };
    saveSettings(nextSettings);
    setSettings(nextSettings);
  }, []);

  const showNativeOptionsDialog = React.useCallback(
    async (items: Array<{id: string; title: string}>) => {
      if (!NativeInputDialog?.showOptions) {
        return null;
      }

      try {
        return await NativeInputDialog.showOptions({
          items,
        });
      } catch (error) {
        return null;
      }
    },
    [],
  );

  const openOptionsModal = React.useCallback(async () => {
    if (optionsDialogOpenRef.current) {
      return;
    }
    if (portraitMode || isInPictureInPicture) {
      handleCloseModal();
      return;
    }

    optionsDialogOpenRef.current = true;
    GamepadManager.setCurrentScreen('');

    const items: Array<{id: string; title: string}> = [];
    if (connectState === CONNECTED) {
      items.push({
        id: 'togglePerformance',
        title: t('Toggle Performance'),
      });
      items.push({
        id: 'toggleVirtualGamepad',
        title: t('Toggle Virtual Gamepad'),
      });
      if (showVirtualGamepad) {
        items.push({
          id: 'editVirtualGamepad',
          title: t('Edit Virtual Gamepad'),
        });
      }
      if (settings.enable_microphone) {
        items.push({
          id: 'toggleMicrophone',
          title: openMicro ? t('Close Microphone') : t('Open Microphone'),
        });
      }
      items.push({
        id: 'pressNexus',
        title: t('Press Nexus'),
      });
      if (route.params?.streamType !== 'cloud') {
        items.push({
          id: 'longPressNexus',
          title: t('Long press Nexus'),
        });
        items.push({
          id: 'sendText',
          title: t('Send text'),
        });
      }
      if (settings.power_on && route.params?.streamType !== 'cloud') {
        items.push({
          id: 'disconnectPowerOff',
          title: t('Disconnect and power off'),
        });
      }
    }
    items.push({
      id: 'disconnect',
      title: t('Disconnect'),
    });

    const result = await showNativeOptionsDialog(items);
    optionsDialogOpenRef.current = false;

    if (result?.action !== 'select') {
      handleCloseModal();
      return;
    }

    handleCloseModal();

    switch (result.id) {
      case 'togglePerformance':
        setShowPerformance(!showPerformance);
        break;
      case 'toggleVirtualGamepad':
        if (showVirtualGamepad) {
          clearMacroTimers();
        }
        setShowVirtualGamepad(!showVirtualGamepad);
        break;
      case 'editVirtualGamepad':
        handleOpenGamepadEditor();
        break;
      case 'toggleMicrophone':
        await handleToggleMic();
        break;
      case 'pressNexus':
        gpState.Nexus = 1;
        setTimeout(() => {
          gpState.Nexus = 0;
        }, 120);
        break;
      case 'longPressNexus':
        gpState.Nexus = 1;
        setTimeout(() => {
          gpState.Nexus = 0;
        }, 1000);
        break;
      case 'sendText':
        openSendTextDialog();
        break;
      case 'disconnectPowerOff':
        requestExit(true);
        break;
      case 'disconnect':
        requestExit(false);
        break;
      default:
        break;
    }
  }, [
    clearMacroTimers,
    connectState,
    handleCloseModal,
    handleOpenGamepadEditor,
    handleToggleMic,
    isInPictureInPicture,
    openMicro,
    openSendTextDialog,
    portraitMode,
    requestExit,
    route.params?.streamType,
    settings.enable_microphone,
    settings.power_on,
    showNativeOptionsDialog,
    showPerformance,
    showVirtualGamepad,
    t,
  ]);

  React.useEffect(() => {
    if (showModal) {
      openOptionsModal();
    }
  }, [openOptionsModal, showModal]);

  const renderVirtualGamepad = () => {
    if (portraitMode) {
      return null;
    }
    if (isInPictureInPicture || !showVirtualGamepad) {
      return null;
    }
    const useCustomVirtualGamepad = settings.custom_virtual_gamepad !== '';
    if (useCustomVirtualGamepad) {
      return (
        <CustomVirtualGamepad
          title={settings.custom_virtual_gamepad}
          opacity={settings.virtual_gamepad_opacity}
          onPressIn={handleButtonPressIn}
          onPressOut={handleButtonPressOut}
          onStickMove={handleStickMove}
          refreshKey={gamepadLayoutVersion}
        />
      );
    } else {
      return (
        <VirtualGamepad
          opacity={settings.virtual_gamepad_opacity}
          onPressIn={handleButtonPressIn}
          onPressOut={handleButtonPressOut}
          onStickMove={handleStickMove}
        />
      );
    }
  };

  const renderPerformancePanel = () => {
    if (!portraitMode && showPerformance && !isInPictureInPicture) {
      return (
        <PerfPanel
          performance={performance}
          streamType={route.params?.streamType}
          inputRate={inputRate}
          inputOptimal={inputOptimal}
          negotiatedCodec={negotiatedCodec}
        />
      );
    } else {
      return null;
    }
  };

  const renderMenu = () => {
    if (!portraitMode && settings.show_menu && !isInPictureInPicture) {
      return (
        <View style={styles.quickMenu}>
          <IconButton
            icon="menu"
            size={28}
            onPress={() => {
              setShowModal(true);
            }}
          />
        </View>
      );
    } else {
      return null;
    }
  };

  const useFsrRenderer = !!settings.fsr;
  const fsrSharpness = settings.fsr_display_options?.sharpness ?? 2;
  const hdrEnabled = !!settings.hdr_tone_mapping;
  const handleNativePointerInput = React.useCallback(
    (event: PointerWireData) => {
      if (!webrtcClient || !settings.native_touch) {
        return;
      }

      webrtcClient.getChannelProcessor('input')?.queuePointerInput([event]);
    },
    [settings.native_touch, webrtcClient],
  );

  const video_format = settings.native_touch ? '' : settings.video_format;
  const loadingPosterUrl =
    typeof route.params?.postUrl === 'string' ? route.params.postUrl : '';
  const showLoadingPoster = loading && !!loadingPosterUrl;
  const portraitSafeTop =
    portraitMode && Platform.OS === 'android'
      ? StatusBar.currentHeight || 0
      : 0;
  const portraitVideoHeight = Math.round((screenWidth * 9) / 16);

  const renderStreamPlayer = (containerStyle: any, playerStyle: any) => {
    if (showLoadingPoster || !remoteStream.current?.toURL()) {
      return null;
    }

    const objectFit = video_format === 'Zoom' ? 'cover' : 'contain';

    if (useFsrRenderer) {
      return (
        <View style={containerStyle}>
          <RTCFsrView
            style={playerStyle}
            zOrder={9}
            objectFit={objectFit}
            streamURL={remote}
            videoFormat={video_format || ''}
            fsrEnabled={true}
            fsrSharpness={fsrSharpness}
            hdrEnabled={hdrEnabled}
          />
          <NativeTouchOverlay
            enabled={!!settings.native_touch && !isInPictureInPicture}
            videoFormat={video_format || ''}
            onPointerInput={handleNativePointerInput}
          />
        </View>
      );
    }

    return (
      <View style={containerStyle}>
        <RTCView
          style={playerStyle}
          zOrder={9}
          objectFit={objectFit}
          streamURL={remote}
          videoFormat={video_format || ''}
        />
        <NativeTouchOverlay
          enabled={!!settings.native_touch && !isInPictureInPicture}
          videoFormat={video_format || ''}
          onPointerInput={handleNativePointerInput}
        />
      </View>
    );
  };

  const renderPortraitVirtualGamepad = () => {
    if (!portraitMode || connectState !== CONNECTED) {
      return null;
    }

    return (
      <PortraitVirtualGamepad
        layout={settings.native_portrait_gamepad_layout}
        opacity={settings.virtual_gamepad_opacity ?? 0.7}
        editing={portraitGamepadEditing}
        onEditingChange={setPortraitGamepadEditing}
        onLayoutChange={savePortraitGamepadLayout}
        onResetDefault={resetPortraitGamepadLayout}
        onPressIn={handleButtonPressIn}
        onPressOut={handleButtonPressOut}
        onStickMove={handleStickMove}
      />
    );
  };

  const confirmPortraitExit = () => {
    Alert.alert(t('Warning'), t('Exit stream?'), [
      {
        text: t('Cancel'),
        style: 'cancel',
      },
      {
        text: t('Confirm'),
        style: 'destructive',
        onPress: () => requestExit(false),
      },
    ]);
  };

  if (portraitMode) {
    return (
      <View style={styles.portraitContainer}>
        {showLoadingPoster && (
          <View style={styles.loadingPosterContainer} pointerEvents="none">
            <Image
              source={{uri: loadingPosterUrl}}
              style={styles.loadingPosterBackdrop}
              resizeMode="cover"
              blurRadius={8}
            />
            <Image
              source={{uri: loadingPosterUrl}}
              style={styles.loadingPoster}
              resizeMode="contain"
            />
            <View style={styles.loadingPosterMask} />
          </View>
        )}

        {loading && (
          <Spinner
            loading={true}
            text={loadingText}
            textStyle={
              showLoadingPoster ? styles.loadingSpinnerText : undefined
            }
            cancelable={true}
            closeCb={() => {
              setLoading(false);
              confirmPortraitExit();
            }}
          />
        )}

        <View
          style={[
            styles.portraitVideoFrame,
            {
              height: portraitVideoHeight,
              marginTop: portraitSafeTop,
            },
          ]}>
          {renderStreamPlayer(
            styles.portraitPlayerContainer,
            styles.portraitPlayer,
          )}
        </View>

        <View style={styles.portraitControls}>
          {renderPortraitVirtualGamepad()}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {showLoadingPoster && !isInPictureInPicture && (
        <View style={styles.loadingPosterContainer} pointerEvents="none">
          <Image
            source={{uri: loadingPosterUrl}}
            style={styles.loadingPosterBackdrop}
            resizeMode="cover"
            blurRadius={8}
          />
          <Image
            source={{uri: loadingPosterUrl}}
            style={styles.loadingPoster}
            resizeMode="contain"
          />
          <View style={styles.loadingPosterMask} />
        </View>
      )}

      {loading && !isInPictureInPicture && (
        <Spinner
          loading={true}
          text={loadingText}
          textStyle={showLoadingPoster ? styles.loadingSpinnerText : undefined}
          cancelable={true}
          closeCb={() => {
            setLoading(false);
            setShowModal(true);
          }}
        />
      )}

      {renderStreamPlayer(styles.playerContainer, styles.player)}

      {renderPerformancePanel()}

      {renderVirtualGamepad()}

      <VirtualGamepadEditor
        visible={!portraitMode && showGamepadEditor && !isInPictureInPicture}
        profileName={editorProfile || getActiveProfileName()}
        onSave={handleSaveGamepadLayout}
        onCancel={() => setShowGamepadEditor(false)}
      />

      {renderMenu()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'black',
  },
  loadingPosterContainer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingPosterBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  loadingPosterMask: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.32)',
  },
  loadingPoster: {
    ...StyleSheet.absoluteFillObject,
  },
  loadingSpinnerText: {
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: {width: 0, height: 2},
    textShadowRadius: 6,
  },
  playerContainer: {
    flex: 1,
    width: '100%',
    backgroundColor: 'black',
  },
  player: {
    flex: 1,
    width: '100%',
    backgroundColor: 'black',
  },
  portraitContainer: {
    flex: 1,
    backgroundColor: 'black',
  },
  portraitVideoFrame: {
    width: '100%',
    backgroundColor: 'black',
  },
  portraitPlayerContainer: {
    flex: 1,
    width: '100%',
    backgroundColor: 'black',
  },
  portraitPlayer: {
    flex: 1,
    width: '100%',
    backgroundColor: 'black',
  },
  portraitControls: {
    flex: 1,
    backgroundColor: '#050505',
  },
  quickMenu: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    zIndex: 99,
  },
});

function NativeStreamScreen(props: NativeStreamScreenProps) {
  return <NativeStreamScreenBase {...props} />;
}

export default NativeStreamScreen;
