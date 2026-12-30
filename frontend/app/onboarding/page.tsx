"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { lirePeriode } from "@/lib/data";
import OnboardingStepper from "@/components/onboarding/OnboardingStepper";
import StepBusiness, { type BusinessDraft } from "@/components/onboarding/StepBusiness";
import StepContact, { type ContactDraft } from "@/components/onboarding/StepContact";
import StepFiche from "@/components/onboarding/StepFiche";
import EntetePublic from "@/components/EntetePublic";

const STEPS = ["Entreprise", "Contact", "Fiche"];

/**
 * Parcours d'inscription.
 *
 * Une étape par écran : sur un téléphone, un formulaire unique de huit champs
 * décourage plus qu'il n'informe. L'ordre suit une dépendance réelle — on ne
 * peut pas demander l'accès à une fiche Google avant de savoir quelle
 * entreprise on cherche.
 *
 * Le compte est créé à la fin de l'étape « Contact », par /api/auth/register.
 * La fiche se retrouve ensuite par son nom et sa ville, sans l'accord de Google.
 * L'étape peut être passée : le tableau de bord la repropose.
 */
export default function OnboardingPage() {
  return (
    <Suspense fallback={<EntetePublic />}>
      <OnboardingForm />
    </Suspense>
  );
}

/**
 * `useSearchParams` exige une frontière Suspense au-dessus d'elle — sans quoi
 * Next désactive le rendu statique de toute la page. Le repli n'affiche que
 * l'en-tête : l'hydratation est trop rapide pour qu'un artisan voie autre
 * chose qu'un clignement.
 */
function OnboardingForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Préremplissage depuis l'audit public : un artisan qui vient de voir sa
  // fiche à 0/9 ne devrait pas retaper son propre nom d'entreprise trois
  // clics plus tard.
  const entreprisePrefilled = searchParams.get("entreprise")?.trim() || "";

  // Essentiel et Professionnel n'ont pas d'essai : l'inscription mène au paiement.
  const sansEssai = ["essentiel", "professionnel"].includes(searchParams.get("formule") ?? "");

  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [business, setBusiness] = useState<BusinessDraft>({
    company_name: entreprisePrefilled,
    trade_type: null,
    country: "CH",
  });
  const [contact, setContact] = useState<ContactDraft>({
    email: "",
    phone_number: "",
    password: "",
  });
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  /**
   * Crée le compte, puis passe à l'étape Google.
   *
   * La session est ouverte par la route elle-même (cookie httpOnly) : l'artisan
   * est donc connecté dès la sortie de cette fonction, et peut atteindre son
   * tableau de bord même s'il abandonne l'étape suivante.
   */
  async function creerLeCompte() {
    setErreur(null);
    setEnvoi(true);
    try {
      const reponse = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: contact.email,
          password: contact.password,
          phoneNumber: contact.phone_number,
          companyName: business.company_name,
          tradeType: business.trade_type,
          country: business.country,
        }),
      });
      if (reponse.ok) {
        if (sansEssai) router.push(`/abonnement?periode=${lirePeriode(searchParams.get("periode"))}`);
        else setStep(2);
        return;
      }
      const donnees = await reponse.json().catch(() => ({}));
      // Le message du serveur est repris tel quel : il dit précisément ce qui
      // bloque (adresse déjà prise, mot de passe trop court), là où un message
      // générique obligerait l'artisan à deviner.
      setErreur(donnees.error ?? "La création du compte a échoué. Réessayez.");
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau et réessayez.");
    } finally {
      setEnvoi(false);
    }
  }

  if (done) {
    return (
      <div className="app ob-app">
        <main className="ob-main">
          <div className="card ob-done">
            <div className="ob-done-mark" aria-hidden="true">
              ✓
            </div>
            <h1 className="ob-title">Fiche retrouvée</h1>
            <p className="ob-lede">
              Vos 14 jours d&apos;essai commencent. Votre première position apparaît dans quelques
              minutes sur le tableau de bord.
            </p>
            <Link href="/tableau-de-bord" className="btn ob-next">
              Ouvrir le tableau de bord
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <>
      {/* L'en-tête est HORS de la colonne de 460 px : c'est une barre de site,
          elle traverse l'écran. Dedans, elle héritait de la largeur du
          formulaire et son contenu débordait du fond blanc.

          Le lien « Connexion » remplace l'ancien « J'ai déjà un compte » : un
          client déjà inscrit qui clique sur « Essai gratuit » par habitude y
          retrouve sa page de connexion. */}
      <EntetePublic />
      <div className="app ob-app">
        <OnboardingStepper current={step} labels={STEPS} />
      <main className="ob-main">
        {step === 0 && (
          <StepBusiness
            draft={business}
            onChange={(patch) => setBusiness((prev) => ({ ...prev, ...patch }))}
            onNext={() => setStep(1)}
          />
        )}
        {step === 1 && (
          <StepContact
            draft={contact}
            onChange={(patch) => setContact((prev) => ({ ...prev, ...patch }))}
            onNext={creerLeCompte}
            onBack={() => setStep(0)}
            erreur={erreur}
            envoi={envoi}
          />
        )}
        {step === 2 && (
          <StepFiche
            companyName={business.company_name}
            onRattachee={() => setDone(true)}
          />
        )}
        </main>
      </div>
    </>
  );
}
