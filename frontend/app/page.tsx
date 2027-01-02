import type { Metadata } from "next";
import Accueil from "@/components/marketing/Accueil";
import { versions } from "@/lib/langue";

export const metadata: Metadata = {
  // Les mots que tape celui qui cherche ce service : ils n'étaient nulle part
  // sur la page (Déo, 31.12.2026).
  title: "Référencement local et SEO local sur Google Maps — MapArtisans",
  description:
    "Le SEO local pour les métiers qui dépendent de Google Maps : avis demandés automatiquement, position suivie quartier par quartier. Audit gratuit, sans compte.",
  alternates: versions("/", "fr"),
};

export default function Page() {
  return <Accueil langue="fr" />;
}
