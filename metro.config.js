const path = require('path');
const base = require(path.resolve(__dirname, 'metro.config.real.js'));
const S = (f) => path.resolve(__dirname, '.shot', 'stubs', f);
const MAP = [
  [/^react-native-mmkv$/, S('mmkv.js')],
  [/^expo-updates$/, S('updates.js')],
  [/^expo-video-thumbnails$/, S('videothumbs.js')],
  [/^expo-secure-store$/, S('securestore.js')],
  [/codegenNativeComponent/, S('codegen.js')],
  [/^@react-native-masked-view\/masked-view$/, S('masked.js')],
  [/^(react-native-agora|react-native-webrtc|react-native-vision-camera|@react-native-firebase\/.*|react-native-iap|react-native-image-crop-picker)$/, S('proxy.js')],
];
const inner = base.resolver.resolveRequest;
base.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web') for (const [re, file] of MAP) if (re.test(moduleName)) return { type: 'sourceFile', filePath: file };
  return inner(context, moduleName, platform);
};
module.exports = base;
