-- 033 — Répondre aux avis sans attendre l'accès Google : l'accord du client.
--
-- Demandé par Déo le 30.12.2026 : le client nous ajoute comme gestionnaire de sa
-- fiche, l'IA écrit la réponse, il la reçoit par e-mail, et dès qu'il dit OK nous
-- la publions. Positif ou négatif : rien ne part sans ce OK.
--
-- `status` ne change pas de sens : 'approved' veut toujours dire « en ligne sur
-- Google ». L'accord du client est une étape d'avant, d'où ses propres colonnes.

BEGIN;

ALTER TABLE reviews
    ADD COLUMN IF NOT EXISTS demande_le TIMESTAMPTZ,  -- e-mail « votre OK ? » parti
    ADD COLUMN IF NOT EXISTS accord_le  TIMESTAMPTZ,  -- le client a dit OK
    ADD COLUMN IF NOT EXISTS refus_le   TIMESTAMPTZ;  -- il préfère ne pas répondre

-- Le client nous a-t-il ajoutés comme gestionnaire de sa fiche Google ?
ALTER TABLE google_profiles
    ADD COLUMN IF NOT EXISTS gestionnaire_depuis TIMESTAMPTZ;

COMMENT ON COLUMN reviews.accord_le IS
    'Accord du client sur le texte exact de ai_reply_draft, qui ne change plus ensuite.';

COMMIT;
