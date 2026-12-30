-- =============================================================================
-- 031 — Demandes d'avis automatiques
-- =============================================================================
--
-- L'artisan indique qui il vient de servir ; la demande d'avis part toute seule
-- deux heures plus tard, en journée. Il faut donc pouvoir l'ÉCRIRE avant de
-- l'envoyer : `review_requests` acceptait déjà le statut 'pending' depuis la
-- migration 018, il lui manquait la date à laquelle partir.
--
-- Rien n'est retiré, rien n'est réécrit : deux colonnes et deux index.

BEGIN;

ALTER TABLE review_requests
    ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ;

COMMENT ON COLUMN review_requests.due_at IS
    'Heure prevue d''envoi. NULL pour les demandes envoyees a la main.';

-- Le planificateur lit cette table toutes les cinq minutes. Index partiel : il
-- ne porte que sur ce qui reste a envoyer, pas sur tout l'historique.
CREATE INDEX IF NOT EXISTS idx_review_requests_a_envoyer
    ON review_requests (due_at)
    WHERE status = 'pending';

-- Un client saisi deux fois ne doit recevoir qu'UN message. La contrainte est en
-- base et non dans le code : deux clics rapproches passeraient tous deux un
-- SELECT prealable.
CREATE UNIQUE INDEX IF NOT EXISTS uq_review_requests_en_attente
    ON review_requests (google_profile_id, client_phone)
    WHERE status = 'pending';

-- Interrupteur de l'artisan. Il vaut pour TOUS ses clients ou pour aucun : un
-- reglage client par client serait le tri que Google interdit.
ALTER TABLE google_profiles
    ADD COLUMN IF NOT EXISTS auto_review_request BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN google_profiles.auto_review_request IS
    'Demande d''avis automatique apres un rendez-vous honore. Tout ou rien.';

COMMIT;
