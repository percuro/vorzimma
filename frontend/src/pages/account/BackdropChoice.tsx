import { Scene } from '../../components/Scene';
import { useChangeMe } from '../../hooks/useChangeMe';
import { useSession } from '../../hooks/useSession';
import { useT } from '../../i18n';
import { errorText } from '../../lib/api';
import { BACKDROPS } from '../../lib/scenes';

/** The pictures behind Today to choose from, each in the light of this hour. Applies at once. */
export function BackdropChoice() {
  const p = useT().profile;
  const me = useSession();
  const save = useChangeMe();
  const chosen = save.isPending ? save.variables.backdrop : me.backdrop;
  return (
    <>
      <fieldset className="plain views">
        <legend className="sr-only">{p.backdrop}</legend>
        {BACKDROPS.map((backdrop) => (
          <label key={backdrop} className="view">
            {/* The part of the picture that a phone shows */}
            <span className={`sky small over-${backdrop}`} aria-hidden="true"><Scene backdrop={backdrop} from={1290} width={620} /></span>
            <span className="title">
              <input type="radio" name="backdrop" value={backdrop} checked={backdrop === chosen} onChange={() => save.mutate({ backdrop })} />
              {p.backdrops[backdrop]}
            </span>
          </label>
        ))}
      </fieldset>
      {save.isError && <p className="error" role="alert">{errorText(save.error)}</p>}
    </>
  );
}
