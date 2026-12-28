import { Link, useLocation, useParams } from 'react-router-dom';
import { Card, EmptyState, Icon, QueryBoundary } from '@/components/ui';
import { useMyPeople } from '@/features/people/hooks';
import { useUserId } from '@/features/profile/hooks';
import { splitAddResults } from '../directAdd';
import { useGroup } from '../hooks';
import type { AddMemberResult } from '../types';
import { GroupCodeCard } from './GroupCodeCard';
import { AddResultsSummary } from './PeoplePicker';
import { ShareGroupButton } from './ShareGroupButton';

type ReadyState = { addResults?: AddMemberResult[] } | null;

/** Figma "Create group — Success": celebration icon, name, add results, QR + ID card, Share, Done. */
export default function GroupReadyPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const me = useUserId();
  const group = useGroup(id);
  const people = useMyPeople();
  const addResults = (location.state as ReadyState)?.addResults ?? [];
  const { notAdded } = splitAddResults(addResults);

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
                  {notAdded.length > 0
                    ? 'Your group is ready, though some people could not be added. Share the QR code or ID with them.'
                    : 'Group is ready! Share the QR code or ID so friends can join.'}
                </p>
              </div>
              {addResults.length > 0 && (
                <div className="mt-6">
                  <AddResultsSummary
                    results={addResults}
                    people={people.data ?? []}
                    members={g.everyone}
                    me={me}
                  />
                </div>
              )}
              <Card className="mt-6">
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
