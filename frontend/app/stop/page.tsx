import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import { ChatIcon, CheckIcon } from "@/components/icons";
import PiedDePage from "@/components/PiedDePage";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Ne plus recevoir de SMS",
  description: "Retirez votre numéro des demandes d'avis envoyées par MapArtisans.",
  robots: { index: false, follow: false },
};

/**
 * Page de désabonnement, atteinte depuis le lien du SMS.
 *
 * Les SMS partent d'un expéditeur alphanumérique : le destinataire ne peut pas
 * répondre « STOP », son téléphone le lui dit explicitement. Cette page est
 * donc le SEUL moyen de refuser, et elle doit rester simple — un champ, un
 * bouton, aucun compte à créer.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { ok, e } = await searchParams;

  return (
    <div className="lp">
      <EntetePublic />
      <main className="stop">
        {ok ? (
          <Bandeau
            page
            icone={<CheckIcon />}
            titre="C'est enregistré"
            texte="Ce numéro ne recevra plus aucune demande d'avis, d'aucune entreprise qui utilise MapArtisans. Vous n'avez rien d'autre à faire."
          />
        ) : (
          <>
            <Bandeau
              page
              icone={<ChatIcon />}
              titre="Ne plus recevoir de SMS"
              texte="Indiquez le numéro qui a reçu le message. Nous le retirons tout de suite, pour toutes les entreprises, pas seulement celle qui vous a écrit."
            />

            {e && (
              <p className="ob-erreur" role="alert">
                {e === "2"
                  ? "L'enregistrement a échoué. Réessayez dans un instant."
                  : "Ce numéro ne semble pas valide. Écrivez-le ainsi\u00a0: +41 79 123 45 67."}
              </p>
            )}

            <form className="card da-form" method="post" action="/api/stop">
              <label className="field-label" htmlFor="phone">
                Votre numéro de mobile
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="+41 79 123 45 67"
                className="field-control"
              />
              <button type="submit" className="btn">
                Me désabonner
              </button>
            </form>

            <p className="stop-note">
              C&apos;est définitif. Aucun compte n&apos;est créé&nbsp;: nous gardons seulement votre
              numéro, pour ne plus vous écrire.
            </p>
          </>
        )}
      </main>
      <PiedDePage />
    </div>
  );
}
