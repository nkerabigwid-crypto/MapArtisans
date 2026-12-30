/**
 * Lien qui ouvre WhatsApp avec un texte déjà écrit.
 *
 * Sans numéro : la personne choisit elle-même à qui l'envoyer. Un envoi
 * automatique par WhatsApp demanderait un compte professionnel vérifié par Meta
 * et des modèles de message approuvés — ce lien n'en a pas besoin.
 */
export function lienWhatsApp(texte: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texte)}`;
}
