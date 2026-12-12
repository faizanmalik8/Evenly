import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router-dom';
import { AppHeader, Button, FormMessage, Input } from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { useJoinGroup } from '../hooks';
import { extractJoinCode, formatJoinCode } from '../joinCode';
import { joinCodeSchema, joinProblem, type JoinCodeValues } from '../schemas';
import { QrScannerBox } from './QrScannerBox';

/**
 * Figma "Join group": scanner, "or", paste group ID. Also opened from a QR link
 * (/join/:code), which fills in the ID; the user still taps Join so nobody joins by accident.
 */
export default function JoinGroupPage() {
  const { code: codeFromLink } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack('/');
  const join = useJoinGroup();
  const [problem, setProblem] = useState<string | null>(null);
  const linked = codeFromLink ? extractJoinCode(codeFromLink) : null;
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<JoinCodeValues, unknown, ReturnType<typeof joinCodeSchema.parse>>({
    resolver: zodResolver(joinCodeSchema),
    defaultValues: { code: linked ? formatJoinCode(linked) : (codeFromLink ?? '') },
  });

  function submit(code: string) {
    setProblem(null);
    join.mutate(code, {
      onSuccess: (r) => {
        const msg = joinProblem(r.status);
        if (msg || !r.groupId) setProblem(msg ?? 'Something went wrong. Please try again.');
        else void navigate(`/groups/${r.groupId}`, { replace: true });
      },
    });
  }

  function onScan(text: string) {
    const code = extractJoinCode(text);
    if (!code) {
      setProblem("This QR code isn't an Evenly group code.");
      return;
    }
    setValue('code', formatJoinCode(code), { shouldValidate: true });
    submit(code);
  }

  return (
    <>
      <AppHeader title="Join group" onBack={goBack} />
      <main className="flex flex-col gap-5 px-4 pb-8">
        {!linked && <QrScannerBox onResult={onScan} />}
        {!linked && (
          <div className="flex items-center gap-3 text-small text-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
        )}
        {linked && (
          <p className="text-body text-muted">
            You were invited to a group. Tap Join group to become a member.
          </p>
        )}
        <form
          onSubmit={handleSubmit((v) => submit(v.code))}
          noValidate
          className="flex flex-col gap-5"
        >
          <Input
            label={linked ? 'Group ID' : 'Paste group ID'}
            placeholder="e.g. K7QMX-2PA9R"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            hint="Ask any member for the code"
            error={errors.code?.message}
            {...register('code')}
          />
          {problem && <FormMessage>{problem}</FormMessage>}
          {join.isError && <FormMessage>{describeError(join.error)}</FormMessage>}
          <Button type="submit" fullWidth loading={join.isPending}>
            Join group
          </Button>
        </form>
      </main>
    </>
  );
}
