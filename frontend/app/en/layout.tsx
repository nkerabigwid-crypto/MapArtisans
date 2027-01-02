import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";

const titre = "MapArtisans — Local SEO and visibility on Google Maps";
const description =
  "For every local trade that depends on its place on Google Maps. Automatic review requests, position tracking, a text message report every week.";

export const metadata: Metadata = {
  openGraph: {
    type: "website",
    locale: "en_GB",
    siteName: "MapArtisans",
    url: `${SITE_URL}/en`,
    title: titre,
    description,
  },
  twitter: { card: "summary_large_image", title: titre, description },
};

/**
 * La langue est posée sur le contenu, et non sur `<html>` : la racine est commune
 * à tout le site. Un lecteur d'écran lit quand même ces pages en anglais.
 */
export default function LayoutAnglais({ children }: LayoutProps<"/en">) {
  return <div lang="en">{children}</div>;
}
