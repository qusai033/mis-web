import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Authenticator, ThemeProvider } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './theme.css';
import './config';
import { uaTheme } from './amplifyTheme';
import { AuthProvider } from './auth/AuthProvider';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider theme={uaTheme}>
      {/* Provider shares auth state with every page, not just the login screen */}
      <Authenticator.Provider>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </Authenticator.Provider>
    </ThemeProvider>
  </React.StrictMode>,
);
