import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

/**
 * A sheet of the frame, over whatever page is open: the "+" and the search. It opens within the tap (a phone
 * only brings up its keyboard then) or by its name in the address (`?open=name`, the shortcuts at the app's
 * icon). It belongs to the page it was opened on: leaving that page closes it.
 */
export function useOnTop(name: string) {
  const { pathname } = useLocation();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const asked = params.get('open') === name;
  const close = () => {
    setOpenOn(null);
    if (!asked) return;
    params.delete('open');
    setParams(params, { replace: true });
  };
  return { open: asked || openOn === pathname, show: () => setOpenOn(pathname), close };
}
