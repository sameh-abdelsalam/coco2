// Whether the store shows its full theme (owner, 2026-12-09): asked once per visit with the theme's
// lightest page; the server answers themed false when there is no working full theme (or, with a
// preview link, no draft one), and then the whole store shows its built-in design.

import { useCallback, useEffect, useState } from 'react';
import { coco } from './client';
import { withPreview } from './preview';

export function useFullTheme(): [boolean | null, () => void] {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    coco.get<{ themed: boolean; problem?: string }>(withPreview('/page?name=not_found')).then(
      (r) => alive && setOn(r.themed || !!r.problem),
      () => alive && setOn(false),
    );
    return () => {
      alive = false;
    };
  }, []);
  // A page that answers themed false (the theme broke meanwhile) turns the whole store back.
  const builtIn = useCallback(() => setOn(false), []);
  return [on, builtIn];
}
