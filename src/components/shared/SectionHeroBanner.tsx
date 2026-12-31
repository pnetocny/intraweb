import { HeroBanner } from "@/components/shared/HeroBanner";
import { getSectionHero } from "@/lib/section-hero";
import type { SectionHeroKey } from "@/lib/section-hero-config";

export async function SectionHeroBanner({
  sectionKey,
  className = "mb-4",
}: {
  sectionKey: SectionHeroKey;
  className?: string;
}) {
  const hero = await getSectionHero(sectionKey);
  if (!hero.enabled || !hero.url) {
    return null;
  }
  return (
    <HeroBanner
      src={hero.url}
      heightPx={hero.heightPx}
      position={hero.position}
      alt={hero.alt ?? hero.label}
      title={hero.title}
      subtitle={hero.subtitle}
      className={className}
    />
  );
}
