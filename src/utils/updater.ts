import pkg from '../../package.json';

const updater = () => {
  // barbs fork: never check upstream Geocld/XStreaming releases
  void pkg;
  return Promise.resolve(false);
};

export default updater;
