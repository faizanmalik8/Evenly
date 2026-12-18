import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContextValue } from './authContext';
import { RouteGuard, type RouteHandle } from './RouteGuard';

let auth: AuthContextValue;
let profile: {
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  data?: { phone: string | null };
  refetch: () => void;
};

vi.mock('./authContext', () => ({ useAuth: () => auth }));
vi.mock('@/features/profile/hooks', () => ({ useMyProfile: () => profile }));
const prefetched: string[] = [];
vi.mock('./prefetch', () => ({ prefetchHome: (_qc: unknown, me: string) => prefetched.push(me) }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));

const signedIn = {
  status: 'signedIn',
  session: { user: { id: 'u1' } },
  retry: () => {},
} as unknown as AuthContextValue;
const signedOut = { status: 'signedOut', retry: () => {} } as AuthContextValue;
const ready = (phone: string | null) => ({
  isPending: false,
  isError: false,
  isFetching: false,
  error: null,
  data: { phone },
  refetch: () => {},
});

const page = (name: string, access?: RouteHandle['access']) => ({
  path: name === 'home' ? '/' : `/${name}`,
  element: <p>{name} screen</p>,
  handle: access ? { access } : undefined,
});

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: <RouteGuard />,
        children: [
          page('welcome', 'public'),
          page('login', 'public'),
          page('setup', 'setup'),
          page('reset-password', 'any'),
          page('home'),
          page('profile'),
          { path: '/join/:code', element: <p>join screen</p> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
}

describe('RouteGuard', () => {
  beforeEach(() => {
    profile = ready('+923001234567');
    sessionStorage.clear();
  });

  it('returns to a join link after logging in', async () => {
    auth = signedOut;
    renderAt('/join/K7QMX2PA9R');
    expect(await screen.findByText('welcome screen')).toBeInTheDocument();
    expect(sessionStorage.getItem('evenly.returnTo')).toBe('/join/K7QMX2PA9R');
    cleanup();
    auth = signedIn;
    renderAt('/login');
    expect(await screen.findByText('join screen')).toBeInTheDocument();
    expect(sessionStorage.getItem('evenly.returnTo')).toBeNull();
  });

  it('returns to a join link after first-time setup', async () => {
    sessionStorage.setItem('evenly.returnTo', '/join/K7QMX2PA9R');
    auth = signedIn;
    renderAt('/setup');
    expect(await screen.findByText('join screen')).toBeInTheDocument();
  });

  it('ignores unsafe return paths', async () => {
    sessionStorage.setItem('evenly.returnTo', '//evil.example.com');
    auth = signedIn;
    renderAt('/login');
    expect(await screen.findByText('home screen')).toBeInTheDocument();
  });

  it('sends signed-out users from app screens to Welcome', async () => {
    auth = signedOut;
    renderAt('/profile');
    expect(await screen.findByText('welcome screen')).toBeInTheDocument();
  });

  it('shows public screens when signed out', async () => {
    auth = signedOut;
    renderAt('/login');
    expect(await screen.findByText('login screen')).toBeInTheDocument();
  });

  it('sends signed-in users away from public screens', async () => {
    auth = signedIn;
    renderAt('/login');
    expect(await screen.findByText('home screen')).toBeInTheDocument();
  });

  it('sends users without a phone to first-time setup', async () => {
    auth = signedIn;
    profile = ready(null);
    renderAt('/profile');
    expect(await screen.findByText('setup screen')).toBeInTheDocument();
  });

  it('keeps set-up users out of setup', async () => {
    auth = signedIn;
    renderAt('/setup');
    expect(await screen.findByText('home screen')).toBeInTheDocument();
  });

  it('lets set-up users into app screens', async () => {
    auth = signedIn;
    renderAt('/profile');
    expect(await screen.findByText('profile screen')).toBeInTheDocument();
    // Home's data starts loading together with the profile check
    expect(prefetched).toContain('u1');
  });

  it("shows 'any' screens in every state", async () => {
    auth = signedOut;
    renderAt('/reset-password');
    expect(await screen.findByText('reset-password screen')).toBeInTheDocument();
  });

  it('shows a retry when the profile fails to load', async () => {
    auth = signedIn;
    profile = { ...ready(null), isError: true, data: undefined, error: new Error('boom') };
    renderAt('/profile');
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
  });

  it('shows loading while the profile loads (never a blank screen)', async () => {
    auth = signedIn;
    profile = { ...ready(null), isPending: true, data: undefined };
    renderAt('/profile');
    expect(await screen.findByText('Loading your profile…')).toBeInTheDocument();
  });
});
