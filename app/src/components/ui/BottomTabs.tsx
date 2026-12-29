import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

export type TabKey = 'home' | 'people' | 'spending' | 'inbox' | 'profile';
type Tab = { key: TabKey; to: string; label: string; icon: IconName; activeIcon: IconName };

const primaryTabs: Tab[] = [
  { key: 'home', to: '/', label: 'Home', icon: 'home', activeIcon: 'homeFilled' },
  { key: 'people', to: '/people', label: 'People', icon: 'group', activeIcon: 'groupFilled' },
  {
    key: 'spending',
    to: '/spending',
    label: 'Spending',
    icon: 'pieChart',
    activeIcon: 'pieChartFilled',
  },
  { key: 'inbox', to: '/inbox', label: 'Inbox', icon: 'inbox', activeIcon: 'inboxFilled' },
  { key: 'profile', to: '/profile', label: 'Profile', icon: 'person', activeIcon: 'personFilled' },
];

type BottomTabsProps = {
  /** Shows the orange dot on Inbox. */
  hasUnread?: boolean;
  /** Which tabs to show. Defaults to all five. */
  tabs?: TabKey[];
  className?: string;
};

/** Primary bottom navigation: white bar, top border, 5 tabs, teal filled icon when active. */
export function BottomTabs({ hasUnread = false, tabs, className }: BottomTabsProps) {
  const shown = tabs ? primaryTabs.filter((t) => tabs.includes(t.key)) : primaryTabs;
  return (
    <nav
      aria-label="Primary"
      className={cn(
        'border-t border-line bg-card px-1 pt-[9px] pb-[max(8px,env(safe-area-inset-bottom))] shadow-nav',
        className,
      )}
    >
      <ul className="flex items-center justify-around">
        {shown.map((tab) => (
          <li key={tab.to} className="min-w-0 flex-1">
            <NavLink
              to={tab.to}
              end={tab.to === '/' || tab.to === '/people'}
              className={({ isActive }) =>
                cn(
                  'relative mx-auto flex min-h-11 w-full min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[11px] leading-tight font-medium whitespace-nowrap sm:text-caption',
                  isActive ? 'text-primary' : 'text-muted',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon name={isActive ? tab.activeIcon : tab.icon} size={24} />
                  <span>{tab.label}</span>
                  {tab.to === '/inbox' && hasUnread && (
                    <>
                      <span
                        aria-hidden="true"
                        className="absolute top-0.5 right-3 size-2 rounded-full bg-accent"
                      />
                      <span className="sr-only">(unread)</span>
                    </>
                  )}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
