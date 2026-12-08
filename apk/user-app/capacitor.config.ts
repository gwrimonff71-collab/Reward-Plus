const config = {
  appId: 'com.cashorbit.app',
  appName: 'CashOrbit',
  webDir: '../../dist',
  server: {
    androidScheme: 'https',
    url: process.env.CASHORBIT_APP_URL || 'https://cashorbit.app/index.html',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
