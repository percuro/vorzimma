import { useOutletContext } from 'react-router-dom';

/** What the frame around the pages offers them (components/AppLayout.tsx). */
export interface Frame {
  /** Opens the search, within the tap */
  search: () => void;
}

/** null: a page on its own, as in its tests */
export const useFrame = () => useOutletContext<Frame | null>() ?? null;
