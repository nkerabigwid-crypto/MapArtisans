import { TAILLE, imagePartage } from "@/lib/imagePartage";

export const alt = "MapArtisans — nous vous aidons à améliorer votre visibilité sur Google Maps";
export const size = TAILLE;
export const contentType = "image/png";

export default function Image() {
  return imagePartage({
    debut: "Nous vous aidons à améliorer",
    fin: "votre visibilité sur Google Maps.",
    mots: "Référencement local · SEO local · Google Maps",
  });
}
