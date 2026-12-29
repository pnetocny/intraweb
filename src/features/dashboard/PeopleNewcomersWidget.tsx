import Link from "next/link";

export type NewcomerItem = {
  id: string;
  name: string;
  groups: string;
};

export function PeopleNewcomersWidget({ people }: { people: NewcomerItem[] }) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">Noví kolegové</h2>
        <Link href="/lide" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
          Adresář
        </Link>
      </div>
      {people.length === 0 ? (
        <p className="mt-3 text-[length:14px] leading-5 text-[var(--text-muted)]">Zatím tu nejsou žádní noví kolegové k zobrazení.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {people.map((person) => (
            <li key={person.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <p className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">{person.name}</p>
              {person.groups ? <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">{person.groups}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
