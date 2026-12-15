import type { CapacitorConfig } from '@capacitor/cli';

const liveServerUrl =
  process.env.CAPACITOR_SERVER_URL ||
  'https://ais-pre-o3dmiq6rt5myn2pzvkf6ba-396094646265.asia-southeast1.run.app';

const config: CapacitorConfig = {
  appId: 'uz.sirdaryo.yuridiktexnikumi',
  appName: 'Sirdaryo Yuridik Texnikumi',
  webDir: 'dist',
  server: {
    url: liveServerUrl,
    androidScheme: 'https',
    cleartext: false,
    errorPath: 'offline.html',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
