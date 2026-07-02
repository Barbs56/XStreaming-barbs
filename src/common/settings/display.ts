import i18next from '../../i18n';

const {t} = i18next;

const display = [
  {
    name: 'resolution',
    type: 'radio',
    title: t('Resolution'),
    description: t('Set resolution, support 720P/1080P/1080P(HQ)'),
    tips: t('resolutionTips'),
    data: [
      {value: 720, text: '720P'},
      {value: 1080, text: '1080P'},
      {value: 1081, text: '1080P(HQ)/1440P'},
    ],
  },
  {
    name: 'fsr',
    type: 'radio',
    title: t('FSR'),
    description: t('FSR_desc'),
    data: [
      {value: false, text: t('Disable')},
      {value: true, text: t('Enable')},
    ],
  },
  {
    name: 'video_format',
    type: 'radio',
    title: t('Video stream format'),
    description: t(
      'Select video stream format, if you want video fullscreen, please select Stretch or Zoom',
    ),
    data: [
      {value: '', text: t('Aspect ratio')},
      {value: 'Stretch', text: t('Stretch')},
      {value: 'Zoom', text: t('Zoom')},
      {value: '16:10', text: '16:10'},
      {value: '18:9', text: '18:9'},
      {value: '21:9', text: '21:9'},
      {value: '4:3', text: '4:3'},
    ],
  },
  {
    name: 'picture_in_picture',
    type: 'radio',
    title: t('Picture in picture'),
    description: t('PictureInPictureDesc'),
    data: [
      {value: false, text: t('Disable')},
      {value: true, text: t('Enable')},
    ],
  },
  {
    name: 'native_portrait_mode',
    type: 'radio',
    title: t('Native portrait mode'),
    description: t('NativePortraitModeDesc'),
    data: [
      {value: false, text: t('Disable')},
      {value: true, text: t('Enable')},
    ],
  },
  {
    name: 'native_low_latency_decoder',
    type: 'radio',
    title: t('Ultra low latency decoding'),
    description: t('UltraLowLatencyDecoderDesc'),
    data: [
      {value: false, text: t('Disable')},
      {value: true, text: t('Enable')},
    ],
  },
  {
    name: 'xhome_bitrate_mode',
    type: 'radio',
    title: t('Host stream bitrate'),
    description: t(
      'Set the host streaming bitrate (Note: Higher bitrate is not always better; the final bitrate will be determined by streaming negotiation)',
    ),
    data: [
      {value: 'auto', text: t('Auto')},
      {value: 'custom', text: t('Custom')},
    ],
  },
  {
    name: 'xcloud_bitrate_mode',
    type: 'radio',
    title: t('Cloud stream bitrate'),
    description: t(
      'Set the cloud streaming bitrate (Note: Higher bitrate is not always better; the final bitrate will be determined by streaming negotiation)',
    ),
    data: [
      {value: 'auto', text: t('Auto')},
      {value: 'custom', text: t('Custom')},
    ],
  },
  {
    name: 'codec',
    type: 'radio',
    title: t('Codec'),
    description: t('codec_desc'),
    tips: t('codec_tips'),
    data: [
      {value: '', text: t('Auto')},
      {value: 'video/H264-42e', text: t('codec_h264_main_title')},
      {value: 'video/H264-420', text: t('codec_h264_constrained_title')},
      {value: 'video/H264-low', text: t('codec_h264_baseline_title')},
    ],
  },
  // {
  //   name: 'fsr_sharpness',
  //   type: 'slider',
  //   min: 0,
  //   max: 20,
  //   step: 1,
  //   title: t('fsr_sharpness_title'),
  //   description: t('fsr_sharpness_desc'),
  //   data: [],
  // },
  {
    name: 'show_performance',
    type: 'radio',
    title: t('Show performance'),
    description: t('Always display the performance panel'),
    data: [
      {value: true, text: t('Enable')},
      {value: false, text: t('Disable')},
    ],
  },
  {
    name: 'performance_style',
    type: 'radio',
    title: t('Performance show style'),
    description: t('Setting performance show style'),
    data: [
      {value: true, text: t('Horizon')},
      {value: false, text: t('Vertical')},
    ],
  },
  {
    name: 'show_menu',
    type: 'radio',
    title: t('show_menu_title'),
    description: t('show_menu_desc'),
    data: [
      {value: false, text: t('Disable')},
      {value: true, text: t('Enable')},
    ],
  },
];

export default display;
