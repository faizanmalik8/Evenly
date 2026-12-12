import { useNavigate } from 'react-router-dom';

/**
 * Back button behaviour: go back in history when there is somewhere to go back to inside the app,
 * otherwise (opened from a link) go to `fallback`. React Router keeps the position in history.state.idx.
 */
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  return () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) void navigate(-1);
    else void navigate(fallback, { replace: true });
  };
}
