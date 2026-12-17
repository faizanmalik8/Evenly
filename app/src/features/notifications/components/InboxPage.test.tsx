import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppNotification } from '../types';
import InboxPage from './InboxPage';

let list: AppNotification[] = [];
const markRead = { mutate: vi.fn(), isPending: false, isError: false, error: null };
vi.mock('../hooks', () => ({
  useInbox: () => ({ status: 'success', data: list, isPending: false, isError: false }),
  useMarkRead: () => markRead,
}));

vi.mock('./PushCard', () => ({ PushCard: () => null }));

const G = '11111111-2222-3333-4444-555555555555';
const note = (change: Partial<AppNotification>): AppNotification => ({
  id: 'n1',
  type: 'payment_sent',
  title: 'Sara says they paid you Rs 1,200',
  body: 'Confirm or reject it · Office Lunch',
  data: { group_id: G, url: `/groups/${G}?tab=balances` },
  is_read: false,
  created_at: new Date().toISOString(),
  ...change,
});

function Where() {
  const loc = useLocation();
  return <p>at {loc.pathname + loc.search}</p>;
}
const renderInbox = () =>
  render(
    <MemoryRouter initialEntries={['/inbox']}>
      <Routes>
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe('Inbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list = [];
  });

  it('shows an empty state', () => {
    renderInbox();
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument();
  });

  it('marks unread in words, and opens the linked screen', async () => {
    list = [
      note({}),
      note({
        id: 'n2',
        type: 'member_joined',
        title: 'Bilal joined Murree Trip',
        body: 'New member · Murree Trip',
        is_read: true,
      }),
    ];
    renderInbox();
    expect(screen.getAllByText('Unread')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /Sara says they paid you/ }));
    expect(markRead.mutate).toHaveBeenCalledWith(['n1']);
    expect(screen.getByText(`at /groups/${G}?tab=balances`)).toBeInTheDocument();
  });

  it('does not mark a read one again', async () => {
    list = [note({ is_read: true })];
    renderInbox();
    await userEvent.click(screen.getByRole('button', { name: /Sara says/ }));
    expect(markRead.mutate).not.toHaveBeenCalled();
  });

  it('marks all read', async () => {
    list = [note({}), note({ id: 'n2' })];
    renderInbox();
    await userEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(markRead.mutate).toHaveBeenCalledWith(null);
  });
});
