import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { directoryInitials, telHref } from "@/lib/people-directory";

export type PeopleCard = {
  id: string;
  name: string;
  displayName: string;
  email: string;
  image: string | null;
  lastName: string | null;
  firstName: string | null;
  team: string | null;
  jobTitle: string | null;
  phone: string | null;
  managerId: string | null;
  managerName: string | null;
  position: string | null;
  division: string | null;
  location: string | null;
};

function PersonAvatar({ person, size }: { person: PeopleCard; size: "sm" | "lg" }) {
  return (
    <Avatar size={size === "sm" ? "default" : "lg"} className={size === "sm" ? "size-8" : "size-12"}>
      {person.image ? <AvatarImage src={person.image} alt="" /> : null}
      <AvatarFallback className="bg-[var(--surface-muted)] text-[var(--text-primary)]">
        {directoryInitials(person)}
      </AvatarFallback>
    </Avatar>
  );
}

export function PeopleDirectory({
  people,
  view,
  highlightedId,
}: {
  people: PeopleCard[];
  view: "table" | "cards";
  highlightedId?: string;
}) {
  if (view === "table") {
    return (
      <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
        <table className="min-w-[72rem] w-full text-left text-[length:14px]">
          <thead className="bg-[var(--surface-muted)] text-[var(--text-primary)]">
            <tr>
              <th className="px-3 py-2 font-semibold">Fotka</th>
              <th className="px-3 py-2 font-semibold">Příjmení a jméno</th>
              <th className="px-3 py-2 font-semibold">Divize</th>
              <th className="px-3 py-2 font-semibold">Tým</th>
              <th className="px-3 py-2 font-semibold">Pobočka</th>
              <th className="px-3 py-2 font-semibold">Pracovní pozice</th>
              <th className="px-3 py-2 font-semibold">Pracovní e-mail</th>
              <th className="px-3 py-2 font-semibold">Telefon</th>
              <th className="px-3 py-2 font-semibold">Nadřízený</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const highlighted = highlightedId === person.id;
              return (
                <tr
                  key={person.id}
                  className={`border-t border-[var(--border)] ${
                    highlighted ? "bg-[var(--prose-highlight-primary)]" : "bg-[var(--surface-raised)]"
                  }`}
                >
                  <td className="px-3 py-2">
                    <PersonAvatar person={person} size="sm" />
                  </td>
                  <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{person.displayName}</td>
                  <td className="px-3 py-2 text-[var(--text-primary)]">{person.division ?? "—"}</td>
                  <td className="px-3 py-2 text-[var(--text-primary)]">{person.team ?? "—"}</td>
                  <td className="px-3 py-2 text-[var(--text-primary)]">{person.location ?? "—"}</td>
                  <td className="px-3 py-2 text-[var(--text-primary)]">{person.jobTitle ?? person.position ?? "—"}</td>
                  <td className="px-3 py-2">
                    <a
                      href={`mailto:${person.email}`}
                      className="text-[var(--brand-primary)] underline-offset-4 hover:underline"
                    >
                      {person.email}
                    </a>
                  </td>
                  <td className="px-3 py-2">
                    {person.phone ? (
                      <a
                        href={telHref(person.phone)}
                        className="text-[var(--brand-primary)] underline-offset-4 hover:underline"
                      >
                        {person.phone}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {person.managerId && person.managerName ? (
                      <Link
                        href={`/lide?nadrizeny=${encodeURIComponent(person.managerId)}`}
                        className="text-[var(--brand-primary)] underline-offset-4 hover:underline"
                      >
                        {person.managerName}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {people.map((person) => (
        <li
          key={person.id}
          className={`flex h-full min-w-0 flex-col rounded-[var(--radius)] border border-[var(--border)] p-4 ${
            highlightedId === person.id
              ? "bg-[var(--prose-highlight-primary)]"
              : "bg-[var(--surface-raised)]"
          }`}
        >
          <div className="flex items-start gap-3">
            <PersonAvatar person={person} size="lg" />
            <div className="min-w-0">
              <p className="break-words text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
                {person.displayName}
              </p>
              <p className="text-[length:14px] leading-5 text-[var(--text-muted)]">
                {person.jobTitle ?? person.position ?? "Zaměstnanec"}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {person.division ? (
              <span className="rounded-full bg-[var(--prose-highlight-primary)] px-2 py-0.5 text-[length:12px] leading-4 text-[var(--text-primary)]">
                {person.division}
              </span>
            ) : null}
            {person.location ? (
              <span className="rounded-full bg-[var(--prose-highlight-accent)] px-2 py-0.5 text-[length:12px] leading-4 text-[var(--text-primary)]">
                {person.location}
              </span>
            ) : null}
            {person.team ? (
              <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[length:12px] leading-4 text-[var(--text-primary)]">
                {person.team}
              </span>
            ) : null}
          </div>
          {person.managerId && person.managerName ? (
            <Link
              href={`/lide?nadrizeny=${encodeURIComponent(person.managerId)}`}
              className="mt-3 text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline"
            >
              Nadřízený: {person.managerName}
            </Link>
          ) : null}
          <div className="mt-auto flex flex-col gap-1 pt-3">
            <a
              href={`mailto:${person.email}`}
              className="inline-flex min-w-0 items-center gap-2 text-[length:14px] font-medium text-[var(--brand-primary)] underline-offset-4 hover:underline"
            >
              <Mail className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{person.email}</span>
            </a>
            {person.phone ? (
              <a
                href={telHref(person.phone)}
                className="inline-flex min-w-0 items-center gap-2 text-[length:14px] font-medium text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                <Phone className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{person.phone}</span>
              </a>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
