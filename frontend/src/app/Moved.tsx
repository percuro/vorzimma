import { Navigate, useLocation } from 'react-router-dom';

/** An address from before: leads to where the page is now, with everything it carried. */
export function Moved({ to, also }: { to: string; also?: Record<string, string> }) {
  const params = new URLSearchParams(useLocation().search);
  for (const [name, value] of Object.entries(also ?? {})) params.set(name, value);
  return <Navigate to={{ pathname: to, search: params.toString() }} replace />;
}
