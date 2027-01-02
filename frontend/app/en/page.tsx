import type { Metadata } from "next";
import Accueil from "@/components/marketing/Accueil";
import { versions } from "@/lib/langue";

export const metadata: Metadata = {
  title: "Local SEO and Google Maps visibility — MapArtisans",
  description:
    "Local SEO for every trade that depends on Google Maps: automatic review requests, position tracked area by area. Free audit, no account needed.",
  alternates: versions("/", "en"),
};

export default function Page() {
  return <Accueil langue="en" />;
}
