import { Link } from 'react-router-dom';
import { AppHeader, Avatar, EmptyState, QueryBoundary } from '@/components/ui';
import { useMyProfile, useUserId } from '@/features/profile/hooks';
import emptyGroups from '@/assets/illustrations/empty-groups.svg';

/** Phase 1 placeholder for Home: greets the user. Groups replace the body in Phase 3. */
export default function HomePage() {
  const userId = useUserId();
  const profile = useMyProfile(userId);

  return (
    <QueryBoundary query={profile} loadingLabel="Loading…" errorTitle="Couldn't load your profile">
      {(p) => (
        <>
          <AppHeader
            eyebrow="Assalam-o-Alaikum,"
            title={p.full_name.split(' ')[0] ?? p.full_name}
            action={
              <Link
                to="/profile"
                aria-label="Your profile"
                className="tap-target block rounded-full"
              >
                <Avatar name={p.full_name} seed={p.id} />
              </Link>
            }
          />
          <main className="px-4 pb-8">
            <EmptyState
              illustration={emptyGroups}
              title="Groups are coming soon"
              description="Creating and joining groups arrives in the next phases. For now, add your payment methods so friends know where to pay you."
              actions={
                <Link
                  to="/profile/payment-methods"
                  className="inline-flex h-[52px] w-full items-center justify-center rounded-control border border-line bg-card px-5 text-button font-semibold text-ink"
                >
                  Payment methods
                </Link>
              }
            />
          </main>
        </>
      )}
    </QueryBoundary>
  );
}
