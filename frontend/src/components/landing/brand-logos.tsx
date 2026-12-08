import Image from "next/image";
import type { BrandLogo } from "@/lib/brand";

/** Row of organizer logos. `surface` decides which artwork needs an outline or inversion. */
export function BrandLogos({ logos, surface, className }: { logos: BrandLogo[]; surface: "light" | "dark"; className?: string }) {
  return (
    <span className={["brand-logos", className ?? ""].filter(Boolean).join(" ")}>
      {logos.map((logo) => (
        <Image
          key={logo.src}
          src={logo.src}
          alt={logo.alt}
          width={logo.width}
          height={logo.height}
          sizes="96px"
          className={[
            "brand-logo",
            surface === "light" && logo.light ? "brand-logo-outline" : "",
            surface === "dark" && logo.ink ? "brand-logo-invert" : ""
          ]
            .filter(Boolean)
            .join(" ")}
        />
      ))}
    </span>
  );
}
