import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

type Tab = { to: string; label: string; icon: IconName; activeIcon: IconName };

const primaryTabs: Tab[] = [
  { to: '/', label: 'Home', icon: 'home', activeIcon: 'homeFilled' },
  { to: '/friends', label: 'Friends', icon: 'group', activeIcon: 'groupFilled' },
  { to: '/spending', label: 'Spending', icon: 'pieChart', activeIcon: 'pieChartFilled' },
  { to: '/inbox', label: 'Inbox', icon: 'inbox', activeIcon: 'inboxFilled' },
  { to: '/profile', label: 'Profile', icon: 'person', activeIcon: 'personFilled' },
];

type BottomTabsProps = {
  /** Shows the orange dot on Inbox. */
  hasUnread?: boolean;
  className?: string;
};

/** Figma "Nav - Primary navigation": white bar, top border, 5 tabs, teal filled icon when active. */
export function BottomTabs({ hasUnread = false, className }: BottomTabsProps) {
  return (
    <nav
      aria-label="Primary"
      className={cn(
        'border-t border-line bg-card px-2 pt-[9px] pb-[max(8px,env(safe-area-inset-bottom))] shadow-nav',
        className,
      )}
    >
      <ul className="flex items-center justify-between">
        {primaryTabs.map((tab) => (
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
