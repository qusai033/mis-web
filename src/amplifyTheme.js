// Re-skins the Amplify Authenticator with UA tokens (verify hex values at brand.arizona.edu).
// Token names follow Amplify UI v6 theming; confirm against the Amplify UI theming docs.
import { createTheme } from '@aws-amplify/ui-react';

export const uaTheme = createTheme({
  name: 'ua-theme',
  tokens: {
    colors: {
      primary: {
        10: '#fde8eb', 20: '#f8c3cb', 40: '#EF4056', 60: '#c4142f',
        80: '#AB0520', 90: '#8B0015', 100: '#6e0011',
      },
      font: { interactive: '#1E5288' },
    },
    fonts: {
      default: {
        variable: '"proxima-nova", "Helvetica Neue", Helvetica, Arial, sans-serif',
        static: '"proxima-nova", "Helvetica Neue", Helvetica, Arial, sans-serif',
      },
    },
    radii: { small: '4px', medium: '6px' },
  },
});
