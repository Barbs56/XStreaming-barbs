import React from 'react';
import {StyleSheet, View, NativeModules} from 'react-native';
import {Text} from 'react-native-paper';
import {useTranslation} from 'react-i18next';
import {getSettings} from '../store/settingStore';
import {getXcloudRegionFlag} from '../common/settings/xcloud';
import {getActiveXCloudRegionLabel} from '../utils/xcloudRegions';

const {BatteryModule, AudioSettingModule} = NativeModules;

type Props = {
  performance: any;
  streamType?: string;
  inputRate?: number;
  inputOptimal?: number;
  negotiatedCodec?: string;
};

const PerfPanel: React.FC<Props> = ({performance = {}, streamType, inputRate, inputOptimal, negotiatedCodec}) => {
  const {t} = useTranslation();
  const settings = getSettings();
  const [battery, setBattery] = React.useState(100);
  const [nativeStatus, setNativeStatus] = React.useState<{
    llDecoderPref?: boolean;
    llDecoderFactory?: boolean;
    llDecoderWrapper?: string;
    audioPath?: string;
  }>({});
  const batteryInterval = React.useRef<any>(null);
  const nativeStatusInterval = React.useRef<any>(null);

  const isHorizon = settings.performance_style;
  const xcloudDatacenter =
    streamType === 'cloud' ? getActiveXCloudRegionLabel() : '';
  const xcloudRegionFlag =
    streamType === 'cloud' ? getXcloudRegionFlag(settings.force_region_ip) : '';
  const regionLabel = xcloudDatacenter || xcloudRegionFlag;
  const rttLabel = `${t('RTT')}${regionLabel ? `(${regionLabel})` : ''}`;

  React.useEffect(() => {
    const getBattery = () => {
      BatteryModule.getBatteryLevel()
        .then((level: any) => {
          if (level) {
            setBattery(Number(level));
          } else {
            setBattery(-1);
          }
        })
        .catch((e: any) => {
          console.log(e);
        });
    };
    getBattery();

    // Catch battery every 2 mins
    batteryInterval.current = setInterval(getBattery, 2 * 60 * 1000);

    const refreshNativeStatus = () => {
      AudioSettingModule?.getStreamingNativeStatus?.()
        .then((status: any) => {
          if (status) {
            setNativeStatus(status);
          }
        })
        .catch(() => {});
    };
    refreshNativeStatus();
    nativeStatusInterval.current = setInterval(refreshNativeStatus, 3000);

    return () => {
      batteryInterval.current && clearInterval(batteryInterval.current);
      nativeStatusInterval.current && clearInterval(nativeStatusInterval.current);
    };
  }, []);

  const renderBattery = (level: number) => {
    if (level < 20) {
      return `🪫: ${level}%`;
    } else {
      return `🔋: ${level}%`;
    }
  };

  let resolutionText = '';
  if (performance.resolution) {
    resolutionText = performance.resolution;
    if (settings.resolution === 1081) {
      if (settings.fsr) {
        resolutionText = resolutionText + '(HQ + FSR)';
      } else {
        resolutionText = resolutionText + '(HQ)';
      }
    } else {
      if (settings.fsr) {
        resolutionText = resolutionText + '(FSR)';
      }
    }
  }

  let llDecoderLine = '';
  if (nativeStatus.llDecoderPref !== undefined) {
    const pref = nativeStatus.llDecoderPref ? 'on' : 'off';
    let state = nativeStatus.llDecoderWrapper || 'unknown';
    if (!nativeStatus.llDecoderPref) {
      state = 'inactive';
    } else if (!nativeStatus.llDecoderFactory) {
      state = 'inactive';
    }
    llDecoderLine = `LL dec: ${pref} / ${state}`;
  }

  return (
    <View style={isHorizon ? styles.containerH : styles.containerV}>
      <View style={isHorizon ? styles.wrapperH : styles.wrapperV}>
        <View>
          <Text style={styles.text}>
            {resolutionText || '-1'} {isHorizon ? '| ' : ''}{' '}
          </Text>
        </View>
        <View>
          <Text style={styles.text}>
            {rttLabel}: {performance.rtt || '-1'} {isHorizon ? '| ' : ''}
          </Text>
        </View>
        <View>
          <Text style={styles.text}>
            {t('JIT')}: {performance.jit || '-1'} {isHorizon ? '| ' : ''}
          </Text>
        </View>
        <View>
          <Text style={styles.text}>
            {t('FPS')}: {performance.fps || '-1'} {isHorizon ? '| ' : ''}
          </Text>
        </View>
        <View>
          <Text style={styles.text}>
            {t('FD')}: {performance.fl || '-1'} {isHorizon ? '| ' : ''}
          </Text>
        </View>
        <View>
          <Text style={styles.text}>
            {t('PL')}: {performance.pl || '-1'} {isHorizon ? '| ' : ''}
          </Text>
        </View>
        <View>
          <Text style={styles.text}>
            {t('Bitrate')}: {performance.br || '-1'} {isHorizon ? '| ' : ''}
          </Text>
        </View>
        {negotiatedCodec ? (
          <View>
            <Text style={styles.text}>
              {`Codec: ${negotiatedCodec}`}
              {isHorizon ? ' | ' : ''}
            </Text>
          </View>
        ) : null}
        {llDecoderLine ? (
          <View>
            <Text style={styles.text}>
              {llDecoderLine}
              {isHorizon ? ' | ' : ''}
            </Text>
          </View>
        ) : null}
        {nativeStatus.audioPath ? (
          <View>
            <Text style={styles.text}>
              {`Audio: ${nativeStatus.audioPath}`}
              {isHorizon ? ' | ' : ''}
            </Text>
          </View>
        ) : null}
        <View>
          <Text style={styles.text}>
            {t('DT')}: {performance.decode || '-1'}
            {isHorizon ? ' | ' : ''}
          </Text>
        </View>
        {inputRate !== undefined && (
          <View>
            <Text style={styles.text}>
              {`Input: ${inputRate}hz`}
              {isHorizon ? ' | ' : ''}
            </Text>
          </View>
        )}
        {inputOptimal !== undefined && inputOptimal > 0 && (
          <View>
            <Text style={styles.text}>
              {`Input Optimal: ${inputOptimal}hz`}
              {isHorizon ? ' | ' : ''}
            </Text>
          </View>
        )}
        {battery > -1 && (
          <View>
            <Text style={styles.text}>{renderBattery(battery)}</Text>
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  containerH: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    zIndex: 5,
  },
  wrapperH: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    padding: 2,
    flexDirection: 'row',
  },
  containerV: {
    flex: 1,
    justifyContent: 'flex-start',
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 5,
    padding: 5,
  },
  wrapperV: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    padding: 2,
  },
  text: {
    fontSize: 10,
    color: '#fff',
  },
});

export default PerfPanel;
