-- 039 — Connexion au compte Google du client (accès à l'API accordé le 31.12.2026).
--
-- Demandé par Déo le 01.01.2027 : lire les avis et les chiffres de la fiche, et
-- publier la réponse une fois que le client a dit OK. Jamais avant.
--
-- Google interdit de garder ses contenus plus de 30 jours : `lu_le` date la
-- dernière lecture, et un avis qui n'est plus relu est effacé.

BEGIN;

ALTER TABLE google_profiles
    ADD COLUMN IF NOT EXISTS google_compte         VARCHAR(255), -- accounts/… : sans lui, pas d'avis
    ADD COLUMN IF NOT EXISTS google_connecte_le    TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS google_lecture_due_le TIMESTAMPTZ,  -- prochain passage, repoussé AVANT de lire
    ADD COLUMN IF NOT EXISTS google_avis_lus_le    TIMESTAMPTZ,  -- dernière lecture réussie
    ADD COLUMN IF NOT EXISTS google_coupe_le       TIMESTAMPTZ;  -- Google refuse notre accès : à reconnecter

ALTER TABLE reviews
    ADD COLUMN IF NOT EXISTS lu_le          TIMESTAMPTZ,  -- dernière lecture chez Google
    ADD COLUMN IF NOT EXISTS envoyee_le     TIMESTAMPTZ,  -- réponse remise à Google, après le OK
    ADD COLUMN IF NOT EXISTS refusee_google TIMESTAMPTZ;  -- Google n'a pas accepté la réponse

CREATE INDEX IF NOT EXISTS idx_google_lecture_due ON google_profiles (google_lecture_due_le)
    WHERE google_compte IS NOT NULL;

COMMIT;
