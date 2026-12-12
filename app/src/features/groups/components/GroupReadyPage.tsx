import { Link, useParams } from 'react-router-dom';
import { Card, EmptyState, Icon, QueryBoundary } from '@/components/ui';
import { useGroup } from '../hooks';
import { GroupCodeCard } from './GroupCodeCard';
import { ShareGroupButton } from './ShareGroupButton';

/** Figma "Create group — Success": celebration icon, name, QR + ID card, Share, Done. */
export default function GroupReadyPage() {
  const { id = '' } = useParams();
  const group = useGroup(id);

  return (
    <main className="flex min-h-dvh flex-col px-4 pt-8 pb-[max(24px,env(safe-area-inset-bottom))]">
      <QueryBoundary
        query={group}
        loadingLabel="Loading your group…"
        errorTitle="Couldn't load the group"
      >
        {(g) =>
          g ? (
            <>
              <div className="flex flex-col items-center gap-3 text-center">
                <span className="flex size-16 items-center justify-center rounded-full bg-primary-tint text-primary">
                  <Icon name="celebration" size={32} />
                </span>
                <h1 className="text-display font-bold">{g.name}</h1>
                <p className="text-body text-muted">
                  Group is ready! Share the QR code or ID so friends can join.
                </p>
              </div>
              <Card className="mt-8">
                <GroupCodeCard code={g.join_code} groupName={g.name} />
              </Card>
              <div className="mt-auto flex flex-col gap-3 pt-8">
                <ShareGroupButton code={g.join_code} groupName={g.name} variant="secondary" />
                <Link
                  to={`/groups/${g.id}`}
                  replace
                  className="inline-flex h-[52px] w-full items-center justify-center rounded-control bg-primary px-5 text-button font-semibold text-white"
                >
                  Done
                </Link>
              </div>
            </>
          ) : (
            <GroupNotFound />
          )
        }
      </QueryBoundary>
    </main>
  );
}

export function GroupNotFound() {
  return (
    <EmptyState
      icon="group"
      title="Group not found"
      description="It may not exist, or you're not a member. Ask a member for the group QR code or ID."
      actions={
        <Link
          to="/"
          replace
          className="inline-flex h-[52px] w-full items-center justify-center rounded-control border border-line bg-card px-5 text-button font-semibold text-ink"
        >
          Go to Home
        </Link>
      }
    />
  );
}
