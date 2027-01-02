import { TAILLE, imagePartage } from "@/lib/imagePartage";

export const alt = "MapArtisans — we help you improve your visibility on Google Maps";
export const size = TAILLE;
export const contentType = "image/png";

export default function Image() {
  return imagePartage({
    debut: "We help you improve",
    fin: "your visibility on Google Maps.",
    mots: "Local SEO · Google Maps · AI visibility",
  });
}
