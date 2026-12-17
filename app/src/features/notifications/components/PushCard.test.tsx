import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PushState } from '../pushState';
import { PushCard } from './PushCard';

let answer: () => Promise<PushState> = () => Promise.resolve('granted');
let calls = 0;
vi.mock('../push', () => ({
  currentPushState: () => 'default',
  enablePush: () => {
    calls++;
    return answer();
  },
}));

const renderCard = (initial?: PushState) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      <PushCard initial={initial} />
    </QueryClientProvider>,
  );

describe('PushCard', () => {
  beforeEach(() => {
    calls = 0;
  });

  it('turns notifications on with a tap, then hides', async () => {
    answer = () => Promise.resolve('granted');
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }));
    expect(calls).toBe(1);
    expect(screen.queryByText('Get notified on this device')).not.toBeInTheDocument();
  });

  it('explains when the browser blocks them', async () => {
    answer = () => Promise.resolve('denied');
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }));
    expect(await screen.findByText(/Notifications are blocked for Evenly/)).toBeInTheDocument();
  });

  it('shows the error and keeps the button when registering fails', async () => {
    answer = () =>
      Promise.reject(new Error("This device couldn't be registered for notifications"));
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }));
    expect(await screen.findByText(/couldn't be registered/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on notifications' })).toBeEnabled();
  });

  it('tells iPhone users to add to Home Screen', () => {
    renderCard('ios-install');
    expect(screen.getByText(/add Evenly to your Home Screen/)).toBeInTheDocument();
  });

  it('shows nothing when push is on or not set up', () => {
    const { container } = renderCard('granted');
    expect(container).toBeEmptyDOMElement();
    renderCard('unconfigured');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
