-- 037 — Visibilité IA : l'IA cite-t-elle l'entreprise, mois après mois ?
--
-- Demandé par Déo le 31.12.2026, pour Essentiel et Professionnel. L'audit gratuit
-- posait déjà la question, sans rien retenir : impossible de dire si ça bouge.
--
-- Ni le texte des réponses ni les entreprises citées ne sont gardés : on ne
-- compte que « citée » ou « pas citée ».
--
-- `visibilite_ia_due_le` sert aussi de verrou : le planificateur la repousse AVANT
-- de poser les questions. Chaque question est payée, et une panne de l'IA serait
-- sinon refacturée toutes les cinq minutes.

BEGIN;

ALTER TABLE google_profiles
    ADD COLUMN IF NOT EXISTS visibilite_ia_due_le TIMESTAMPTZ;  -- NULL = jamais demandé

CREATE TABLE IF NOT EXISTS visibilite_ia (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    google_profile_id UUID NOT NULL REFERENCES google_profiles(id) ON DELETE CASCADE,
    question          TEXT NOT NULL,
    citee             BOOLEAN NOT NULL,
    demandee_le       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visibilite_ia_fiche
    ON visibilite_ia (google_profile_id, demandee_le DESC);

COMMIT;
