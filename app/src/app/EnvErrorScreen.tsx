/** Shown instead of the app when required environment variables are missing or invalid. */
export function EnvErrorScreen({ problems }: { problems: string[] }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-app flex-col justify-center gap-4 px-4 py-12">
      <h1 className="text-display font-bold">Setup needed</h1>
      <p className="text-body text-muted">
        Evenly can't start because its configuration is incomplete. Fix these in{' '}
        <code className="font-semibold">app/.env.local</code> (copy{' '}
        <code className="font-semibold">app/.env.example</code>), then restart{' '}
        <code className="font-semibold">npm run dev</code>.
      </p>
      <ul className="flex flex-col gap-2 rounded-card border border-rejected/30 bg-rejected-bg p-4 text-small text-rejected">
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </main>
  );
}
