import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mallard.cc',
  appName: 'Companion Connect',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
