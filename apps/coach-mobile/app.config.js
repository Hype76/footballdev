const { createMobileExpoConfig } = require('../mobile-core/appConfig.cjs')

module.exports = createMobileExpoConfig({
  appRole: 'coach',
  bundleIdentifier: 'com.footballplayer.coach',
  description: 'Football Player Coach app for authorised Club Coaches.',
  easProjectId: '347965b1-f32f-47b1-8c86-7aa910fe2cb5',
  name: 'Football Player Coach',
  packageName: 'com.footballplayer.coach',
  plugins: [
    '@react-native-community/datetimepicker',
    ['expo-image-picker', {
      photosPermission: 'Choose photos to add to your Team Resource Library.',
      cameraPermission: false,
      microphonePermission: false,
    }],
    ['react-native-widget-extension', { widgetsFolder: 'widgets', deploymentTarget: '15.1', frequentUpdates: true }],
  ],
  scheme: 'footballplayercoach',
  slug: 'football-player-coach',
  ...(process.env.EXPO_PUBLIC_COACH_REPORT_BETA === 'true' && process.env.FP_COACH_IOS_BETA_VERSION === '1.5.1'
    ? { version: '1.5.1' }
    : process.env.EXPO_PUBLIC_COACH_REPORT_BETA === 'true' ? { version: '1.5.0' } : { version: '1.6.0' }),
})
