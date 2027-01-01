"use client";

import { useCallback, useEffect, useState } from "react";
import type { Diagnostic } from "@/lib/diagnostic";

export interface EtatDiagnostic {
  diagnostic: Diagnostic | null;
  erreur: string | null;
  refaire: () => void;
}

/** Un « : » ou un guillemet ne doit jamais se retrouver seul en début de ligne. */
const espaces = (_cle: string, v: unknown) =>
  typeof v === "string" ? v.replace(/ (?=[:;?!»])/g, "\u00a0").replace(/« /g, "«\u00a0") : v;

/**
 * Le diagnostic de la fiche, demandé une fois la page affichée.
 *
 * `suivi` décrit les recherches suivies et leur dernier relevé : quand il change,
 * le rapport est refait. L'ancien reste à l'écran en attendant.
 */
export function useDiagnostic(profileId: string | null, suivi: string): EtatDiagnostic {
  const [resultat, setResultat] = useState<Omit<EtatDiagnostic, "refaire">>({
    diagnostic: null,
    erreur: null,
  });
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    if (!profileId) return;
    const arret = new AbortController();
    (async () => {
      try {
        const r = await fetch(`/api/fiche/diagnostic?profileId=${encodeURIComponent(profileId)}`, {
          signal: arret.signal,
        });
        const d = JSON.parse(await r.text(), espaces);
        setResultat(
          r.ok
            ? { diagnostic: d as Diagnostic, erreur: null }
            : { diagnostic: null, erreur: d.error ?? "Le diagnostic n'a pas abouti." },
        );
      } catch {
        if (arret.signal.aborted) return;
        setResultat({ diagnostic: null, erreur: "Connexion impossible. Vérifiez votre réseau." });
      }
    })();
    return () => arret.abort();
  }, [profileId, suivi, essai]);

  const refaire = useCallback(() => {
    setResultat({ diagnostic: null, erreur: null });
    setEssai((n) => n + 1);
  }, []);

  return { ...resultat, refaire };
}
