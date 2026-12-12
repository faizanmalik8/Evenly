import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

export type TabKey = 'home' | 'friends' | 'spending' | 'inbox' | 'profile';
type Tab = { key: TabKey; to: string; label: string; icon: IconName; activeIcon: IconName };

const primaryTabs: Tab[] = [
  { key: 'home', to: '/', label: 'Home', icon: 'home', activeIcon: 'homeFilled' },
  { key: 'friends', to: '/friends', label: 'Friends', icon: 'group', activeIcon: 'groupFilled' },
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
  /** Which tabs to show. Each phase adds its tab (NOTES.md); defaults to all five. */
  tabs?: TabKey[];
  className?: string;
};

/** Figma "Nav - Primary navigation": white bar, top border, 5 tabs, teal filled icon when active. */
export function BottomTabs({ hasUnread = false, tabs, className }: BottomTabsProps) {
  const shown = tabs ? primaryTabs.filter((t) => tabs.includes(t.key)) : primaryTabs;
  return (
    <nav
      aria-label="Primary"
      className={cn(
        'border-t border-line bg-card px-2 pt-[9px] pb-[max(8px,env(safe-area-inset-bottom))] shadow-nav',
        className,
      )}
    >
      <ul className="flex items-center justify-around">
        {shown.map((tab) => (
          <li key={tab.to} className="flex-1">
            <NavLink
              to={tab.to}
              end={tab.to === '/'}
              className={({ isActive }) =>
                cn(
                  'relative mx-auto flex min-h-11 min-w-14 flex-col items-center gap-1 text-caption font-medium',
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
