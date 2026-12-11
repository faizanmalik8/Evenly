import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { LoadingState } from '@/components/ui';
import { envResult } from '@/lib/env';
import { AppLayout } from './AppLayout';
import { EnvErrorScreen } from './EnvErrorScreen';
import { Providers } from './Providers';
import { RouteGuard, type RouteHandle } from './RouteGuard';
import { SetupCheckPage } from './SetupCheckPage';

const DesignPage = lazy(() => import('@/dev/DesignPage'));

/** /dev/design needs no backend, so it works even before .env.local is filled in. Dev builds only. */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/design',
        element: (
          <Suspense fallback={<LoadingState />}>
            <DesignPage />
          </Suspense>
        ),
      },
    ]
  : [];

const appRoutes: RouteObject[] = envResult.ok
  ? [
      {
        element: (
          <Providers>
            <AppLayout />
          </Providers>
        ),
        children: [
          {
            element: <RouteGuard />,
            children: [
              {
                path: '/',
                element: <SetupCheckPage />,
                handle: { access: 'any' } satisfies RouteHandle,
              },
              // Phase 1 adds /welcome, /signup, /login ... with access 'public', and protected app screens.
              {
                path: '/welcome',
                element: <Navigate to="/" replace />,
                handle: { access: 'any' } satisfies RouteHandle,
              },
              {
                path: '*',
                element: <Navigate to="/" replace />,
                handle: { access: 'any' } satisfies RouteHandle,
              },
            ],
          },
        ],
      },
    ]
  : [{ path: '*', element: <EnvErrorScreen problems={envResult.problems} /> }];

export const router = createBrowserRouter([...devRoutes, ...appRoutes]);
