"use client";

import { Suspense, useState } from "react";
import TopBar from "@/components/TopBar";
import BottomNav from "@/components/BottomNav";
import HomeView from "@/components/HomeView";
import ReviewsView from "@/components/ReviewsView";
import ReviewModal from "@/components/ReviewModal";
import PostsView from "@/components/PostsView";
import ClientsView from "@/components/ClientsView";
import SettingsView from "@/components/SettingsView";
import ViewGate from "@/components/ViewGate";
import {
  HomeSkeleton,
  ListSkeleton,
  ClientsSkeleton,
  SettingsSkeleton,
} from "@/components/Skeleton";
import SubscriptionBanner from "@/components/SubscriptionBanner";
import BandeauGoogle from "@/components/BandeauGoogle";
import SubscriptionBlocked from "@/components/SubscriptionBlocked";
import { useRouter } from "next/navigation";
import { useDiagnostic } from "@/lib/useDiagnostic";
import { useQueryParam } from "@/lib/useQueryParam";
import type { ViewId } from "@/components/types";
import type { Review, Company } from "@/lib/data";
import type { DonneesTableauDeBord } from "@/lib/server/tableauDeBord";
import AucuneFiche from "@/components/AucuneFiche";
import AgendaView from "@/components/AgendaView";
import AssistantView from "@/components/AssistantView";
import BandeauEssai, { AccesFerme } from "@/components/BandeauEssai";
import ListeClients from "@/components/ListeClients";
import { TRADES } from "@/lib/trades";
import { companyVariants } from "@/lib/data";
import { quandEnvoi } from "@/components/DemandeAvis";

/**
 * Valeurs de repli pour les écrans qui exigent une fiche.
 *
 * Elles ne s'affichent que si l'artisan ouvre Réglages ou Clients sans avoir
 * rattaché sa fiche. Volontairement neutres et vides : afficher un exemple
 * ferait croire à des données réelles.
 */
const PROFIL_VIDE = {
  business_name: "",
  city: "",
  keyword: "",
  ai_auto_reply: true,
  google_connected: false,
  google_coupe: false,
  google_lus_le: null,
  best_rank: 0,
};

const QR_VIDE = { label: "", scans_count: 0, code_slug: "", place_id: null };

/**
 * Libellé lisible du métier, pour le sous-titre de l'en-tête.
 *
 * `trade_type` porte un identifiant technique (« vtc », « electricien ») :
 * l'afficher tel quel donnerait « vtc · Sion » en tête de chaque écran.
 */
const METIER_LABEL: Record<string, string> = Object.fromEntries(
  TRADES.map((t) => [t.value, t.court]),
);

const SUB_LABEL: Record<string, string> = {
  /*
   * `incomplete` : compte créé, aucun paiement. C'est l'état de TOUT nouvel
   * inscrit, et il n'avait pas de libellé — l'écran affichait « INCOMPLETE »
   * en brut, ce qui se lit comme un défaut du compte plutôt que comme une
   * étape restante.
   */
  incomplete: "Abonnement à activer",
  active: "Abonnement actif",
  trialing: "Période d'essai",
  past_due: "Paiement en retard",
  canceled: "Abonnement résilié",
};

const SUB_TONE: Record<string, "good" | "warn" | "bad"> = {
  // `warn` et non `bad` : rien n'est cassé, il reste une étape à faire.
  incomplete: "warn",
  active: "good",
  trialing: "good",
  past_due: "warn",
  canceled: "bad",
};

export default function TableauDeBord({ donnees }: { donnees: DonneesTableauDeBord }) {
  const router = useRouter();
  const activeCompany = donnees.company;
  const googleProfile = donnees.profile;
  const qrCode = donnees.qrCode;
  // Aucune source réelle pour l'instant : la détection de concurrents n'est
  // branchée sur rien. Une liste vide vaut mieux que des exemples inventés
  // présentés comme des signalements réels.
  const competitorFlags: never[] = [];
  const [view, setView] = useState<ViewId>("home");
  // Lus des données, pas recopiés dans un état : la réponse qui vient d'être
  // écrite doit apparaître au rafraîchissement.
  const reviews: Review[] = donnees.reviews;
  const [openReviewId, setOpenReviewId] = useState<string | null>(null);
  const [motCle, setMotCle] = useState<string | null>(null);
  // Lu du serveur à chaque rafraîchissement : une copie locale ne verrait pas le
  // rendez-vous qu'on vient d'ajouter.
  const rendezVous = donnees.rendezVous;

  // ?status=past_due | canceled | trialing — voir README. Sans paramètre, on
  // reste sur l'abonnement actif.
  /*
   * Simulation d'état d'abonnement, réservée au développement.
   *
   * Elle servait à montrer les écrans « impayé » et « résilié » sans toucher à
   * la base. Maintenant que l'écran affiche de VRAIES données, la laisser
   * active en production permettrait à un client de se voir résilié à tort et
   * d'écrire au support pour un état qu'il a lui-même déclenché.
   *
   * Elle ne donne aucun accès supplémentaire : les variantes ne font que
   * dégrader l'état affiché, jamais l'améliorer.
   */
  const parametreStatut = useQueryParam("status");
  const statusOverride =
    process.env.NODE_ENV === "production" ? null : parametreStatut;
  const [reactivated, setReactivated] = useState(false);
  const simulated: Company | undefined = statusOverride
    ? companyVariants[statusOverride]
    : undefined;
  const company = reactivated ? activeCompany : (simulated ?? activeCompany);

  /*
   * L'accès vient du serveur, pas d'un test refait ici. Deux calculs séparés
   * finiraient par diverger, et celui de l'écran est le plus facile à
   * contourner — c'est celui qui ouvre les données.
   */
  const isBlocked = !donnees.accesOuvert || company.subscription_status === "canceled";
  // Le bandeau n'apparaît qu'au dernier tiers : affiché dès le premier jour, il
  // transformerait l'essai en compte à rebours anxieux.
  const essaiAAnnoncer =
    donnees.joursEssai !== null && donnees.joursEssai > 0 && donnees.joursEssai <= 3;
  const isPastDue = company.subscription_status === "past_due";
  // Ici et non dans l'accueil : changer d'onglet ne doit pas redemander à Google
  // ce qu'on vient de lui payer.
  const diagnostic = useDiagnostic(
    isBlocked ? null : donnees.profileId,
    donnees.suivi.map((s) => `${s.motCle}@${s.releve?.le ?? ""}`).join("|"),
  );

  const needsReviewCount = reviews.filter((r) => r.status === "needs_review").length;
  const rdvCount = rendezVous.filter((r) => r.status === "confirmed").length;

  /**
   * Marque un rendez-vous honoré ou annulé.
   *
   * L'écran est relu du serveur APRÈS sa confirmation : l'inverse ferait
   * disparaître un rendez-vous toujours en base.
   */
  /**
   * Relance une demande d'avis vers un client déjà servi.
   *
   * Renvoie le message d'erreur du serveur plutôt qu'un texte générique : il
   * explique le plafond mensuel atteint, le délai de trois mois entre deux
   * sollicitations ou le désabonnement — trois cas où l'artisan doit
   * comprendre, pas seulement constater que ça ne part pas.
   */
  async function handleDemanderAvis(phone: string): Promise<string | null> {
    if (!donnees.profileId) return "Retrouvez d'abord votre fiche Google.";
    const reponse = await fetch("/api/avis/demander", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId: donnees.profileId, clientPhone: phone }),
    });
    const data = await reponse.json().catch(() => ({}));
    if (reponse.ok) router.refresh();
    return reponse.ok ? null : (data.error ?? "L'envoi a échoué.");
  }

  async function handleStatutRdv(
    id: string,
    statut: "honored" | "canceled",
  ): Promise<string | null> {
    if (!donnees.profileId) return null;
    const reponse = await fetch("/api/rendez-vous", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ficheId: donnees.profileId, rendezVousId: id, statut }),
    });
    if (!reponse.ok) {
      window.alert("La mise à jour a échoué. Réessayez dans un instant.");
      return null;
    }
    router.refresh();
    const { avis } = (await reponse.json().catch(() => ({}))) as {
      avis?: { prevueLe?: string; message?: string } | null;
    };
    if (avis?.prevueLe) return `La demande d'avis partira ${quandEnvoi(avis.prevueLe)}.`;
    return avis?.message ? `Pas de demande d'avis : ${avis.message}` : null;
  }
  const openReview = reviews.find((r) => r.id === openReviewId) ?? null;

  async function handleDecision(
    avisId: string,
    action: "accord" | "refus" | "publiee",
    texte: string,
  ): Promise<string | null> {
    const reponse = await fetch("/api/avis/reponse", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ficheId: donnees.profileId, avisId, action, texte }),
    }).catch(() => null);
    if (!reponse?.ok) {
      const d = (await reponse?.json().catch(() => null)) as { error?: string } | null;
      return d?.error ?? "Pas de connexion. Réessayez.";
    }
    setOpenReviewId(null);
    router.refresh();
    return null;
  }

  /** Un ancien avis, lu chez Google et resté sans réponse. */
  async function handleEcrire(avisId: string): Promise<{ reponse: string } | { erreur: string }> {
    const r = await fetch("/api/avis/reponse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ficheId: donnees.profileId, avisId }),
    }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { reponse?: string; error?: string } | null;
    if (!r?.ok || !d?.reponse) return { erreur: d?.error ?? "Pas de connexion. Réessayez." };
    router.refresh();
    return { reponse: d.reponse };
  }

  return (
    <div className="app">
      <TopBar
        companyName={company.company_name}
        sousTitre={
          googleProfile?.city
            ? `${METIER_LABEL[company.trade_type] ?? company.trade_type} · ${googleProfile.city}`
            : null
        }
        subLabel={SUB_LABEL[company.subscription_status] ?? company.subscription_status}
        subTone={SUB_TONE[company.subscription_status] ?? "good"}
        onOpenSettings={() => setView("settings")}
      />

      <Suspense fallback={null}>
        <BandeauGoogle />
      </Suspense>

      {/* Accès à la console d'administration.
          Elle répond 404 à qui n'est pas administrateur : sans ce lien, même
          l'exploitant devait retaper l'adresse de mémoire. */}
      {donnees.estAdmin && (
        <a className="admin-acces" href="/admin">
          Console d&apos;administration
        </a>
      )}

      {/* Avertissement de plafond SMS.
          Discret et non bloquant : il informe et propose, il n'interrompt
          rien. L'artisan reste libre de ne rien faire — mais il ne découvre
          plus la limite au moment de l'atteindre. */}
      {donnees.messageQuotaSms && (
        <div className="quota-bandeau" role="status">
          <span className="quota-texte">{donnees.messageQuotaSms}</span>
          <a className="quota-lien" href="/abonnement">
            Voir les formules
          </a>
        </div>
      )}

      {essaiAAnnoncer && (
        <BandeauEssai jours={donnees.joursEssai!} onVoirFormules={() => setView("settings")} />
      )}

      {isPastDue && !isBlocked && (
        <SubscriptionBanner company={company} />
      )}

      {/* Abonnement résilié : le service a cessé, afficher un dashboard vivant
          serait mensonger. On remplace tout le contenu et on retire la nav —
          naviguer entre des écrans inertes n'a pas de sens. */}
      {isBlocked ? (
        <main>
          {donnees.messageAcces ? (
            <AccesFerme message={donnees.messageAcces} impaye={isPastDue} />
          ) : (
            <SubscriptionBlocked company={company} onReactivate={() => setReactivated(true)} />
          )}
        </main>
      ) : (
        <>
      {view === "home" && (
        <main>
          {!donnees.profileId || !googleProfile ? (
            <AucuneFiche
              companyName={activeCompany.company_name}
              preparation={donnees.preparation}
              enEssai={company.subscription_status === "trialing"}
            />
          ) : (
            <ViewGate skeleton={<HomeSkeleton />} what="votre visibilité">
              <HomeView
                profileId={donnees.profileId}
                googleConnecte={googleProfile.google_connected && !googleProfile.google_coupe}
                suivi={donnees.suivi}
                motsClesMax={donnees.motsClesMax}
                visibiliteIa={donnees.visibiliteIa}
                choisi={motCle}
                onChoisir={setMotCle}
                assistant={donnees.assistant}
                onOuvrirAssistant={() => setView("assistant")}
                diagnostic={diagnostic}
                onDemanderAvis={() => setView("clients")}
              />
            </ViewGate>
          )}
        </main>
      )}
      {view === "agenda" && (
        <main>
          <ViewGate skeleton={<ListSkeleton label="Agenda" rows={3} />} what="votre agenda">
            <AgendaView
              rendezVous={rendezVous}
              profileId={donnees.profileId}
              inclus={company.plan_id === "professionnel"}
              assistant={donnees.assistant.inclus}
              onAjoute={() => router.refresh()}
              onStatut={handleStatutRdv}
            />
          </ViewGate>
        </main>
      )}
      {view === "reviews" && (
        <main>
          <ViewGate skeleton={<ListSkeleton label="Avis" />} what="vos avis">
            <ReviewsView
              reviews={reviews}
              disparus={donnees.avisDisparus}
              profileId={donnees.profileId ?? ""}
              onOpenReview={setOpenReviewId}
              onChange={() => router.refresh()}
              geres={donnees.avisGeres}
              google={googleProfile ?? PROFIL_VIDE}
              googleDisponible={donnees.googleDisponible}
              emailGestion={donnees.emailGestion}
            />
          </ViewGate>
        </main>
      )}
      {view === "posts" && (
        <main>
          <ViewGate skeleton={<ListSkeleton label="Posts" rows={3} />} what="vos posts">
            <PostsView
              profileId={donnees.profileId}
              posts={donnees.posts}
              nom={googleProfile?.business_name ?? company.company_name}
              incluses={company.plan_id === "professionnel"}
            />
          </ViewGate>
        </main>
      )}
      {view === "clients" && (
        <main>
          <ViewGate skeleton={<ClientsSkeleton />} what="vos retours clients">
            <>
              <ClientsView qrCode={qrCode ?? QR_VIDE} profileId={donnees.profileId} />
              <ListeClients clients={donnees.clients} onDemanderAvis={handleDemanderAvis} />
            </>
          </ViewGate>
        </main>
      )}
      {view === "assistant" && donnees.profileId && (
        <main>
          <ViewGate skeleton={<SettingsSkeleton />} what="votre assistant">
            <AssistantView
              profileId={donnees.profileId}
              metier={company.trade_type}
              onChange={() => router.refresh()}
            />
          </ViewGate>
        </main>
      )}
      {view === "settings" && (
        <main>
          <ViewGate skeleton={<SettingsSkeleton />} what="vos réglages">
            <SettingsView
              company={company}
              googleProfile={googleProfile ?? PROFIL_VIDE}
              profileId={donnees.profileId}
              avisAutomatique={donnees.avisAutomatique}
              googleDisponible={donnees.googleDisponible}
              onDeconnecte={() => router.refresh()}
              assistant={donnees.assistant}
              preparation={donnees.preparation}
              onOuvrirAssistant={() => setView("assistant")}
              flags={competitorFlags}
            />
          </ViewGate>
        </main>
      )}

      <BottomNav
        active={view}
        onChange={setView}
        needsReviewCount={needsReviewCount}
        rdvCount={rdvCount}
      />

      {/* Toujours monté : Drawer a besoin de rester dans l'arbre pour jouer
          l'animation de sortie et le glissement de fermeture. */}
      <ReviewModal
        review={openReview}
        onClose={() => setOpenReviewId(null)}
        onDecision={handleDecision}
        onEcrire={handleEcrire}
        geres={donnees.avisGeres}
        lienFiche={`https://www.google.com/search?q=${encodeURIComponent(
          `${googleProfile?.business_name ?? ""} ${googleProfile?.city ?? ""}`.trim(),
        )}`}
      />
        </>
      )}
    </div>
  );
}
