import { Link } from 'react-router-dom';
import { AppHeader, Avatar, AvatarStack, EmptyState, Icon, QueryBoundary } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useMyProfile, useUserId } from '@/features/profile/hooks';
import emptyGroups from '@/assets/illustrations/empty-groups.svg';
import { useMyGroups } from '../hooks';
import type { Group } from '../types';

const actionBase =
  'inline-flex h-[52px] flex-1 items-center justify-center gap-2 rounded-control px-4 text-button font-semibold transition-colors';

function CreateJoinButtons({ stacked = false }: { stacked?: boolean }) {
  return (
    <div className={cn('flex gap-3', stacked && 'flex-col')}>
      <Link to="/groups/new" className={cn(actionBase, 'bg-primary text-white hover:bg-[#0d6b64]')}>
        <Icon name="add" size={20} />
        Create group
      </Link>
      <Link to="/join" className={cn(actionBase, 'bg-accent text-ink hover:bg-[#ea6a10]')}>
        <Icon name="qrScanner" size={20} />
        Join group
      </Link>
    </div>
  );
}

/**
 * Figma "Home". Phase 3 shows the greeting, Create/Join and your groups (name and members).
 * The owe/owed cards, the confirmation banner, totals, status chips and amounts arrive with
 * expenses and payments (Phases 4-5).
 */
export default function HomePage() {
  const userId = useUserId();
  const profile = useMyProfile(userId);
  const groups = useMyGroups();
  const name = profile.data?.full_name ?? '';

  return (
    <>
      <AppHeader
        eyebrow="Assalam-o-Alaikum,"
        title={name.split(' ')[0] || ' '}
        action={
          name ? (
            <Link to="/profile" aria-label="Your profile" className="tap-target block rounded-full">
              <Avatar name={name} seed={userId} />
            </Link>
          ) : undefined
        }
      />
      <main className="flex flex-col gap-5 px-4 pb-8">
        <QueryBoundary
          query={groups}
          loadingLabel="Loading your groups…"
          errorTitle="Couldn't load your groups"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              illustration={emptyGroups}
              title="No groups yet"
              description="Create a group for your next trip or meal, or join one with its QR code or group ID."
              actions={<CreateJoinButtons stacked />}
            />
          }
        >
          {(list) => (
            <>
              <CreateJoinButtons />
              <section aria-labelledby="your-groups" className="flex flex-col gap-3">
                <h2 id="your-groups" className="text-heading font-semibold">
                  Your groups
                </h2>
                <ul className="flex flex-col gap-3">
                  {list.map((g) => (
                    <li key={g.id}>
                      <GroupCard group={g} />
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </QueryBoundary>
      </main>
    </>
  );
}

function GroupCard({ group }: { group: Group }) {
  const count = group.members.length;
  return (
    <Link
      to={`/groups/${group.id}`}
      className="flex flex-col gap-3 rounded-card border border-line bg-card p-4 shadow-card hover:bg-bg"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-heading font-semibold">{group.name}</p>
        {!group.join_enabled && (
          <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-caption font-semibold text-muted">
            Joining paused
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <AvatarStack
          people={group.members.map((m) => ({ id: m.user_id, name: m.profile?.full_name ?? '?' }))}
        />
        <span className="text-small text-muted">
          {count} {count === 1 ? 'member' : 'members'}
        </span>
      </div>
    </Link>
  );
}
