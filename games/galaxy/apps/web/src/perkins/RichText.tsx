import { copy } from '../copy/es';
import { Icon } from '../ui/Icon';
import { resourceIcon } from '../ui/resources';
import type { RichPart, RichResource } from './rich';

// PERKINS's rich text drawn as React elements (tutorial v2): a resource is a chip with its icon in its colour, as the
// whole game draws it (ui/resources.ts: the nut for components); a keyword is bold in its tone. Typed out, a chip pops
// in whole (its entrance is CSS).

const words = (kind: RichResource, n: number | null) => copy.perkins.res[kind](n);

/** The text as a screen reader hears it (and the tests read it). */
export function richPlain(parts: readonly RichPart[]): string {
  return parts.map((p) => (p.t === 'res' ? words(p.kind, p.n) : p.v)).join('');
}

export function RichText({ parts }: { parts: readonly RichPart[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.t === 'text' ? (
          p.v
        ) : p.t === 'kw' ? (
          <span key={i} className={`pk-kw ${p.tone}`}>
            {p.v}
          </span>
        ) : (
          <span key={i} className={`pk-res k-${p.kind}`}>
            <Icon name={resourceIcon(p.kind)} />
            {words(p.kind, p.n)}
          </span>
        ),
      )}
    </>
  );
}
