import { ImageResponse } from "next/og";

/**
 * Image d'aperçu pour les partages.
 *
 * POURQUOI ELLE COMPTE ICI PLUS QU'AILLEURS
 *
 * Vos clients partagent par WhatsApp, entre artisans. Un lien sans aperçu
 * s'affiche comme une URL nue dans la conversation : personne ne clique. Avec
 * une image, le lien devient une carte lisible qui dit ce qu'est le service.
 *
 * Générée à la construction, pas à chaque requête : le contenu ne dépend de
 * rien de dynamique.
 */
export const alt = "MapArtisans — nous vous aidons à améliorer votre visibilité sur Google Maps";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 90px",
          // Mêmes couleurs que le site : l'aperçu et la page doivent se
          // reconnaître l'un l'autre.
          background: "#fdf8f4",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 22, marginBottom: 40 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <path
              d="M16 2.5c-5.1 0-9.2 4.1-9.2 9.2 0 6.9 9.2 17.8 9.2 17.8s9.2-10.9 9.2-17.8c0-5.1-4.1-9.2-9.2-9.2z"
              fill="#7c3aed"
            />
            <circle cx="16" cy="11.7" r="3.6" fill="#fdf8f4" />
          </svg>
          <div style={{ fontSize: 52, fontWeight: 700, color: "#141821", letterSpacing: -1 }}>
            MapArtisans
          </div>
        </div>

        <div style={{ fontSize: 62, fontWeight: 700, color: "#141821", lineHeight: 1.12 }}>
          Nous vous aidons à améliorer
        </div>
        <div style={{ fontSize: 62, fontWeight: 700, color: "#7c3aed", lineHeight: 1.12 }}>
          votre visibilité sur Google Maps.
        </div>

        <div style={{ fontSize: 30, color: "#4c5160", marginTop: 38, display: "flex" }}>
          Vos avis et votre position, pour tous les métiers locaux
        </div>
      </div>
    ),
    size,
  );
}
