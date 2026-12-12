import { Avatar, Card, FormMessage, ListGroup, ListRow, QueryBoundary } from '@/components/ui';
import { useLogOut } from '@/features/auth/hooks';
import { describeAuthError } from '@/features/auth/authErrors';
import { formatPhone } from '@/lib/phone';
import { useMyProfile, useUserId } from '../hooks';

/** Figma "Profile" without the My QR row (no personal QR, NOTES.md). */
export default function ProfilePage() {
  const userId = useUserId();
  const profile = useMyProfile(userId);
  const logOut = useLogOut();

  return (
    <>
      <header className="px-4 pt-5 pb-3">
        <h1 className="text-display font-bold">Profile</h1>
      </header>
      <main className="flex flex-col gap-5 px-4 pb-8">
        <QueryBoundary
          query={profile}
          loadingLabel="Loading your profile…"
          errorTitle="Couldn't load your profile"
        >
          {(p) => (
            <Card className="flex items-center gap-3">
              <Avatar name={p.full_name} seed={p.id} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-title font-bold">{p.full_name}</p>
                <p className="text-small text-muted">{formatPhone(p.phone)}</p>
              </div>
            </Card>
          )}
        </QueryBoundary>
        <ListGroup>
          <ListRow icon="wallet" label="Payment methods" to="/profile/payment-methods" />
          <ListRow icon="settings" label="Account settings" to="/profile/settings" />
        </ListGroup>
        {logOut.isError && <FormMessage>{describeAuthError(logOut.error)}</FormMessage>}
        <button
          type="button"
          onClick={() => logOut.mutate()}
          disabled={logOut.isPending}
          className="mx-auto min-h-12 px-6 text-body font-semibold text-rejected disabled:opacity-50"
        >
          {logOut.isPending ? 'Logging out…' : 'Log out'}
        </button>
      </main>
    </>
  );
}
