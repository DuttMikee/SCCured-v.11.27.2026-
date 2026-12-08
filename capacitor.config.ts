import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Development: set CAP_SERVER_URL before `npx cap sync android` so the Android app loads
 * from the laptop's dev server (which also forwards /api calls to the API server):
 *   Emulator:     $env:CAP_SERVER_URL = "http://10.0.2.2:8100"
 *   Real phone:   $env:CAP_SERVER_URL = "http://<laptop IPv4 from ipconfig>:8100"
 * Leave it unset to package the built files from www/ instead.
 */
const devServerUrl = process.env['CAP_SERVER_URL']?.trim();

const config: CapacitorConfig = {
  appId: 'io.ionic.starter',
  appName: 'SCcured',
  webDir: 'www',
  server: devServerUrl
    ? { url: devServerUrl, cleartext: true }
    : { androidScheme: 'http', cleartext: true },
};

export default config;
