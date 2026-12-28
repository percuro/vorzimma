interface PicksProps {
  label: string;
  hint?: string;
  options: { id: number; name: string }[];
  chosen: number[];
  onChange: (chosen: number[]) => void;
}

/** Several of a few: a chip for each, a tap puts it in or out. */
export function Picks({ label, hint, options, chosen, onChange }: PicksProps) {
  const turn = (id: number) => onChange(chosen.includes(id) ? chosen.filter((entry) => entry !== id) : [...chosen, id]);
  return (
    <fieldset className="picks">
      <legend>{label}</legend>
      <div className="chips">
        {options.map(({ id, name }) => <button key={id} type="button" className="chip" aria-pressed={chosen.includes(id)} onClick={() => turn(id)}>{name}</button>)}
      </div>
      {hint && <span className="hint">{hint}</span>}
    </fieldset>
  );
}
