'use client';

import { useEffect, useState } from 'react';
import { api, type MonsterLook } from '@/lib/api-client';
import { personalAnimal, type AnimalInput } from '@/lib/animal';
import { Monster } from '@/components/buddy/Monster';
import { AnimalAvatar } from './AnimalAvatar';

export type FacePerson = AnimalInput & { isUploader?: boolean };

// Members' saved monsters, fetched once per person per page load.
const monsters = new Map<string, Promise<MonsterLook | null>>();
function savedMonster(id: string): Promise<MonsterLook | null> {
  let p = monsters.get(id);
  if (!p) { p = api.monster(id).then((r) => r.look, () => null); monsters.set(id, p); }
  return p;
}

/** A person's picture: their saved monster when they made one (members), else their personal animal. */
export function PersonFace({ person, size = 32, you, className }: { person: FacePerson; size?: number; you?: boolean; className?: string }) {
  const member = person.isUploader === true && !!person.id;
  const [look, setLook] = useState<{ id: string; look: MonsterLook | null } | null>(null);
  useEffect(() => {
    if (!member) return;
    let alive = true;
    savedMonster(person.id).then((l) => { if (alive) setLook({ id: person.id, look: l }); });
    return () => { alive = false; };
  }, [member, person.id]);
  const mine = look?.id === person.id ? look.look : null;

  if (mine) {
    return (
      <span aria-hidden className={`inline-grid shrink-0 select-none place-items-center overflow-hidden rounded-full ${you ? 'ring-2 ring-accent' : ''} ${className ?? ''}`}
        style={{ width: size, height: size, background: `color-mix(in oklab, ${mine.color} 22%, var(--surface, #fff))` }}>
        <Monster me={mine} size={Math.round(size * 1.05)} style={{ marginTop: size * 0.12 }} />
      </span>
    );
  }
  return <AnimalAvatar animal={personalAnimal(person)} size={size} ring={you} className={className} />;
}
