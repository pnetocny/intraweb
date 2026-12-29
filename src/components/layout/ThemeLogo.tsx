import { DEFAULT_LOGO_INVERSE_PATH, DEFAULT_LOGO_PATH } from "@/lib/appearance-tokens";

export function ThemeLogo({
  siteName,
  className,
}: {
  siteName: string;
  className?: string;
}) {
  return (
    <>
      <span className="intraweb-logo-light">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={DEFAULT_LOGO_PATH} alt={siteName} className={className} />
      </span>
      <span className="intraweb-logo-dark" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={DEFAULT_LOGO_INVERSE_PATH} alt="" className={className} />
      </span>
    </>
  );
}
