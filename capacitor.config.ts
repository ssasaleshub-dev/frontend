import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ssasaleshub.crm',
  appName: 'SSA CRM',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    SystemBars: {
      insetsHandling: 'disable',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
      iconColor: '#029858',
    },
  },
};

export default config;

