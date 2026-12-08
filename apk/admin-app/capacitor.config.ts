const config = {
  appId: 'com.apknova.admin',
  appName: 'APK NOVA Admin',
  webDir: '../../dist',
  server: {
    androidScheme: 'https',
    url: process.env.APKNOVA_ADMIN_URL || 'https://cashorbit.app/admin.html',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
