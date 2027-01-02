-- 040 — Avis disparus de Google : gardés un mois pour prévenir le client.
--
-- Demandé par Déo le 02.01.2027. Jusqu'ici, un avis que Google ne renvoyait plus
-- était effacé sans rien dire à personne.
--
-- La copie ne dépasse pas les 30 jours permis par Google : `lu_le` n'avance
-- plus pour un avis disparu, et le ménage de 039 l'efface donc tout seul.

BEGIN;

ALTER TABLE reviews
    ADD COLUMN IF NOT EXISTS disparu_le         TIMESTAMPTZ,  -- première lecture où il manque
    ADD COLUMN IF NOT EXISTS disparu_annonce_le TIMESTAMPTZ;  -- le client a reçu l'e-mail

COMMIT;
