import { Link } from 'react-router-dom';
import logo from '@/assets/logo.svg';
import { cn } from '@/lib/cn';

const buttonBase =
  'inline-flex h-[52px] w-full items-center justify-center rounded-control px-5 text-button font-semibold transition-colors';

/** Figma "Welcome": logo in a white circle, "Evenly" pill, headline, two buttons at the bottom. */
export default function WelcomePage() {
  return (
    <main className="flex min-h-dvh flex-col px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <div className="flex size-24 items-center justify-center rounded-full border border-line bg-card shadow-card">
          <img src={logo} alt="" width={56} height={56} />
        </div>
        <span className="rounded-full bg-primary-tint px-3 py-1 text-label font-semibold text-primary">
          Evenly
        </span>
        <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.4px]">
          Split bills. Stay even.
        </h1>
        <p className="max-w-80 text-body text-muted">
          Keep track of shared expenses with friends in whole rupees. Record who paid, split fairly,
          and settle up outside the app.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <Link to="/signup" className={cn(buttonBase, 'bg-primary text-white hover:bg-[#0d6b64]')}>
          Create account
        </Link>
        <Link
          to="/login"
          className={cn(buttonBase, 'border border-primary bg-card text-primary hover:bg-bg')}
        >
          Log in
        </Link>
      </div>
    </main>
  );
}
