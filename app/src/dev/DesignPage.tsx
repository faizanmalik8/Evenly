import { useState, type ReactNode } from 'react';
import {
  Amount,
  AppHeader,
  Avatar,
  AvatarStack,
  BottomTabs,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Input,
  LoadingState,
  OfflineBanner,
  PillAction,
} from '@/components/ui';
import { icons, type IconName } from '@/components/ui/icons';
import emptyGroups from '@/assets/illustrations/empty-groups.svg';
import { QrScannerBox } from '@/features/groups/components/QrScannerBox';

/**
 * /dev/design: every design-system component, for checking against Figma.
 * Dev builds only. Sample names and amounts here are display samples, not app data.
 */
const people = [
  { id: 'u1', name: 'Faizna Ahmed' },
  { id: 'u2', name: 'Zara Ali' },
  { id: 'u3', name: 'Hamza Akram' },
  { id: 'u4', name: 'Anam Noor' },
  { id: 'u5', name: 'Bilal Khan' },
];

const swatches: Array<[string, string]> = [
  ['primary', '#0F766E'],
  ['primary-tint', '#CCFBF1'],
  ['accent', '#F97316'],
  ['bg', '#F8FAFC'],
  ['card', '#FFFFFF'],
  ['ink', '#0F172A'],
  ['muted', '#475569'],
  ['line', '#E2E8F0'],
  ['owed', '#15803D'],
  ['owe', '#C2410C'],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line px-4 py-6">
      <h2 className="text-label font-semibold tracking-wider text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

export default function DesignPage() {
  const [loading, setLoading] = useState(false);

  return (
    <div className="mx-auto min-h-dvh max-w-app bg-bg pb-24">
      <AppHeader eyebrow="Developer" title="Design system" />

      <Section title="Colours">
        <div className="grid grid-cols-5 gap-2">
          {swatches.map(([name, hex]) => (
            <div key={name} className="flex flex-col items-center gap-1">
              <span
                className="size-12 rounded-control border border-line"
                style={{ background: hex }}
              />
              <span className="text-caption text-muted">{name}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        <p className="text-display font-bold">Display 24 bold</p>
        <p className="text-title font-bold">Title 20 bold</p>
        <p className="text-heading font-semibold">Heading 16 semibold</p>
        <p className="text-button font-semibold">Button 15 semibold</p>
        <p className="text-body">Body 14 regular</p>
        <p className="text-small text-muted">Small 13 muted</p>
        <p className="text-label font-semibold">Label 12 semibold</p>
        <p className="text-caption font-medium">Caption 11 medium</p>
      </Section>

      <Section title="Buttons">
        <div className="flex gap-3">
          <Button icon="add" className="flex-1">
            Create group
          </Button>
          <Button variant="accent" icon="qrScanner" className="flex-1">
            Join group
          </Button>
        </div>
        <Button fullWidth>Create account</Button>
        <Button variant="secondary" fullWidth>
          Secondary
        </Button>
        <Button variant="ghost">Log in</Button>
        <div className="flex gap-3">
          <Button
            className="flex-1"
            loading={loading}
            onClick={() => {
              setLoading(true);
              setTimeout(() => setLoading(false), 1500);
            }}
          >
            Tap to load
          </Button>
          <Button className="flex-1" disabled>
            Disabled
          </Button>
        </div>
        <div className="flex items-center gap-4">
          <IconButton icon="arrowBack" label="Go back" />
          <PillAction icon="qrCode">Share QR / ID</PillAction>
        </div>
      </Section>

      <Section title="Status chips">
        <div className="flex flex-wrap gap-2">
          <Chip status="pending" />
          <Chip status="waiting" />
          <Chip status="confirmed" />
          <Chip status="rejected" />
        </div>
      </Section>

      <Section title="Amounts">
        <div className="grid grid-cols-2 gap-3">
          <Card className="flex flex-col gap-2">
            <span className="text-label font-semibold text-muted">You owe</span>
            <Amount value={3400} tone="owe" size="lg" label={null} />
          </Card>
          <Card className="flex flex-col gap-2">
            <span className="text-label font-semibold text-muted">You are owed</span>
            <Amount value={5200} tone="owed" size="lg" label={null} />
          </Card>
        </div>
        <div className="flex justify-between">
          <Amount value={1600} tone="owe" />
          <Amount value={5200} tone="owed" align="end" />
        </div>
        <Amount value={1234567} label="Total expense" size="sm" />
      </Section>

      <Section title="Avatars">
        <div className="flex items-center gap-4">
          <Avatar name="Faizna Ahmed" size="lg" />
          <Avatar name="Faizna Ahmed" />
          <AvatarStack people={people} />
          <AvatarStack people={people.slice(0, 3)} />
        </div>
      </Section>

      <Section title="Inputs">
        <Input label="Full name" placeholder="Faizna Ahmed" autoComplete="name" />
        <Input
          label="Email address"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
        />
        <Input
          label="Password"
          type="password"
          defaultValue="secret-password"
          autoComplete="new-password"
        />
        <Input label="Amount" inputMode="numeric" hint="Whole rupees only" placeholder="Rs 0" />
        <Input
          label="Phone number"
          defaultValue="0300"
          error="Enter a full number, e.g. +92 300 1234567"
        />
      </Section>

      <Section title="Cards">
        <Card tone="tint" className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-full bg-card text-primary">
              <Icon name="factCheck" size={20} />
            </span>
            <p className="text-small font-semibold">2 payments waiting for your confirmation</p>
          </div>
          <button type="button" className="tap-target text-label font-semibold text-primary">
            Review
          </button>
        </Card>
        <Card className="flex flex-col gap-3">
          <div className="flex items-start justify-between">
            <div className="flex flex-col gap-1">
              <h3 className="text-heading font-semibold">Murree Trip</h3>
              <p className="text-small text-muted">Total expense Rs 24,500</p>
            </div>
            <Chip status="pending" />
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2">
            <AvatarStack people={people} />
            <Amount value={1600} tone="owe" align="end" />
          </div>
        </Card>
      </Section>

      <Section title="Headers">
        <div className="rounded-card border border-line">
          <AppHeader
            eyebrow="Assalam-o-Alaikum,"
            title="Faizna"
            action={<Avatar name="Faizna Ahmed" />}
          />
        </div>
        <div className="rounded-card border border-line">
          <AppHeader
            title="Murree Trip"
            onBack={() => undefined}
            action={<PillAction icon="qrCode">Share QR / ID</PillAction>}
          />
        </div>
      </Section>

      <Section title="Empty state">
        <div className="rounded-card border border-line">
          <EmptyState
            illustration={emptyGroups}
            title="No groups yet"
            description="Create or join your first group to start splitting bills with friends."
            actions={
              <>
                <Button fullWidth>Create group</Button>
                <Button variant="accent" fullWidth>
                  Join group
                </Button>
              </>
            }
          />
        </div>
      </Section>

      <Section title="Error and loading">
        <div className="overflow-hidden rounded-card border border-line">
          <OfflineBanner />
          <ErrorState
            title="No internet connection"
            description="We couldn't refresh your groups right now. Please try again."
            onRetry={() => undefined}
          />
        </div>
        <div className="rounded-card border border-line">
          <LoadingState />
        </div>
      </Section>

      <Section title="Icons">
        <div className="grid grid-cols-6 gap-3 text-ink">
          {(Object.keys(icons) as IconName[]).map((name) => (
            <div key={name} className="flex flex-col items-center gap-1" title={name}>
              <Icon name={name} size={24} />
              <span className="w-full truncate text-center text-[9px] text-muted">{name}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="QR scanner (Join group)">
        <QrScannerBox onResult={(text) => window.alert(`Scanned: ${text}`)} />
      </Section>

      <div className="fixed inset-x-0 bottom-0 mx-auto max-w-app">
        <BottomTabs hasUnread />
      </div>
    </div>
  );
}
