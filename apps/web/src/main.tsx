import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from '@/app/auth';
import { createRouter } from '@/app/router';
import { DocumentViewerHost } from '@/components/document-viewer';
import { ToastProvider } from '@/components/ui/toast';
import { reloadOnScriptBoundary } from '@/lib/site-scripts';
import { createQueryClient } from '@/lib/query-client';
import '@/styles/globals.css';

const queryClient = createQueryClient();
const router = createRouter();
reloadOnScriptBoundary(router);

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} future={{ v7_startTransition: true }} />
          <DocumentViewerHost />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
