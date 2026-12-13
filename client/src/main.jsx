import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/anek-bangla';
import './index.css';
import App from './App';
import { CompareProvider } from './features/funds/context/CompareContext';
import { AuthProvider } from './features/auth/AuthContext';
import { installRipple } from './lib/ripple';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      refetchOnWindowFocus: false,
      // Retry only network/server problems, never 4xx answers like "not found".
      retry: (count, error) => (error?.status === 0 || error?.status >= 500) && count < 2,
    },
  },
});

installRipple();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {/* reducedMotion="user": animations become simple fades when the OS asks for less motion */}
        <MotionConfig reducedMotion="user">
          <AuthProvider>
            <CompareProvider>
              <App />
            </CompareProvider>
          </AuthProvider>
        </MotionConfig>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
