import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { adresse, versions, type PageTraduite } from "@/lib/langue";

/**
 * Plan du site.
 *
 * Ne contient que les pages réellement publiques et indexables. Y déclarer
 * `/tableau-de-bord` ou `/onboarding` reviendrait à demander à Google
 * d'explorer des pages qui redirigent — ce qui dégrade la confiance accordée
 * au plan lui-même.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const maintenant = new Date();
  const url = (chemin: string) => (chemin === "/" ? SITE_URL : `${SITE_URL}${chemin}`);
  /** La page et sa traduction, chacune désignant l'autre. */
  const deuxLangues = (
    page: PageTraduite,
    changeFrequency: "weekly" | "monthly",
    priority: number,
  ): MetadataRoute.Sitemap =>
    (["fr", "en"] as const).map((langue) => ({
      url: url(adresse(page, langue)),
      lastModified: maintenant,
      changeFrequency,
      priority,
      alternates: {
        languages: Object.fromEntries(
          Object.entries(versions(page, langue).languages).map(([l, c]) => [l, url(c)]),
        ),
      },
    }));
  return [
    ...deuxLangues("/", "weekly", 1),
    { url: `${SITE_URL}/questions`, lastModified: maintenant, changeFrequency: "monthly", priority: 0.8 },
    ...deuxLangues("/audit", "monthly", 0.6),
  ];
}
