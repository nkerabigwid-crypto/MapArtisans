import ChiffresGoogle from "./ChiffresGoogle";
import DiagnosticCard from "./DiagnosticCard";
import GeoGridCard from "./GeoGridCard";
import MotsCles from "./MotsCles";
import VisibiliteIaCard from "./VisibiliteIaCard";
import { ordinalFr } from "@/lib/format";
import type { EtatDiagnostic } from "@/lib/useDiagnostic";
import type { EtatAssistant, EtatVisibiliteIa, SuiviMotCle } from "@/lib/data";

interface HomeViewProps {
  profileId: string;
  /** Son compte Google est relié : ses appels et ses itinéraires sont lisibles. */
  googleConnecte: boolean;
  suivi: SuiviMotCle[];
  motsClesMax: number;
  /** `null` si la formule ne comprend pas ce suivi. */
  visibiliteIa: EtatVisibiliteIa | null;
  /** Mot-clé affiché. Retombe sur le principal s'il n'est plus suivi. */
  choisi: string | null;
  onChoisir: (motCle: string) => void;
  assistant: EtatAssistant;
  onOuvrirAssistant: () => void;
  diagnostic: EtatDiagnostic;
  onDemanderAvis: () => void;
}

function jour(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-CH", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Zurich",
  });
}

/** Ce qui a changé depuis le relevé d'avant, en une phrase. */
function evolution(h: SuiviMotCle["historique"]): string {
  if (h.length < 2) return "Premier relevé. Le prochain a lieu dans une semaine.";
  const ecart = h[0].visibles - h[1].visibles;
  if (ecart === 0) return `Comme au relevé du ${jour(h[1].le)}.`;
  const n = Math.abs(ecart);
  return `${n} secteur${n > 1 ? "s" : ""} de ${ecart > 0 ? "plus" : "moins"} qu'au relevé du ${jour(h[1].le)}.`;
}

/**
 * Accueil : ce qu'il faut corriger sur la fiche, puis la position MESURÉE.
 *
 * Appels et itinéraires ne s'affichent qu'une fois son compte Google relié : seul
 * Google les connaît, et un exemple passerait pour son propre chiffre.
 */
export default function HomeView({
  profileId,
  googleConnecte,
  suivi,
  motsClesMax,
  visibiliteIa,
  choisi,
  onChoisir,
  assistant,
  onOuvrirAssistant,
  diagnostic,
  onDemanderAvis,
}: HomeViewProps) {
  const actuel = suivi.find((s) => s.motCle === choisi) ?? suivi[0] ?? null;
  const dernier = actuel?.historique[0] ?? null;

  return (
    <section className="view" aria-label="Accueil">
      {/* Seulement quand il y a quelque chose à faire : allumer l'assistant, ou
          répondre à un client. Le reste du temps, il vit dans les réglages. */}
      {assistant.inclus && (!assistant.actif || assistant.questionsOuvertes > 0) && (
        <div className="card as-annonce">
          <p>
            {assistant.questionsOuvertes > 0
              ? `${assistant.questionsOuvertes} question${assistant.questionsOuvertes > 1 ? "s" : ""} de clients attend${assistant.questionsOuvertes > 1 ? "ent" : ""} votre réponse.`
              : "Votre assistant virtuel peut répondre à vos clients, jour et nuit."}
          </p>
          <button type="button" className="btn" onClick={onOuvrirAssistant}>
            {assistant.questionsOuvertes > 0 ? "Répondre" : "Le préparer"}
          </button>
        </div>
      )}

      <DiagnosticCard
        key={profileId}
        profileId={profileId}
        etat={diagnostic}
        onDemanderAvis={onDemanderAvis}
      />

      {googleConnecte && <ChiffresGoogle profileId={profileId} />}

      <div className="section-label">Votre position sur Google Maps</div>

      {suivi.length > 1 && (
        <div className="filter-row" role="group" aria-label="Mot-clé affiché">
          {suivi.map((s) => (
            <button
              key={s.motCle}
              type="button"
              className={`pill${s === actuel ? " active" : ""}`}
              aria-pressed={s === actuel}
              onClick={() => onChoisir(s.motCle)}
            >
              {s.motCle}
            </button>
          ))}
        </div>
      )}

      {actuel && dernier && (
        <div className="dg-tete">
          <p className="pos-nombre">
            {dernier.visibles} secteur{dernier.visibles > 1 ? "s" : ""} sur {dernier.total}
          </p>
          <p className="pb-texte">
            où vous êtes parmi les 3 premiers pour «&nbsp;{actuel.motCle}&nbsp;».
            {dernier.meilleure !== null && ` Meilleure place\u00a0: ${ordinalFr(dernier.meilleure)}.`}
          </p>
          <p className="pos-suite">{evolution(actuel.historique)}</p>
        </div>
      )}

      {actuel && (
        <GeoGridCard
          geoGrid={{
            keyword: actuel.motCle,
            scan_date: actuel.releve?.le ?? "",
            points: actuel.releve?.points ?? [],
          }}
          noms={diagnostic.diagnostic?.noms ?? {}}
        />
      )}

      {actuel && actuel.historique.length > 1 && (
        <details className="card historique" open>
          <summary>Vos {actuel.historique.length} derniers relevés</summary>
          <table className="historique-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Top 3</th>
                <th scope="col">Meilleure place</th>
              </tr>
            </thead>
            <tbody>
              {actuel.historique.map((h) => (
                <tr key={h.le}>
                  <td>{jour(h.le)}</td>
                  <td>
                    {h.visibles} sur {h.total}
                  </td>
                  <td>{ordinalFr(h.meilleure)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {visibiliteIa && <VisibiliteIaCard etat={visibiliteIa} />}

      <MotsCles profileId={profileId} motsCles={suivi.map((s) => s.motCle)} max={motsClesMax} />
    </section>
  );
}
