-- 034 — La fiche Google se prépare dès le premier mois payé, sans que le client
-- ait à la demander.
--
-- Demandé par Déo le 30.12.2026 : « une fois le client payé, Stripe nous donne
-- l'information et nous mettons tout en place ».
--
-- Une table à part, une ligne par entreprise : la clé primaire garantit que le
-- travail n'est lancé qu'UNE fois, même si Stripe répète son message ou encaisse
-- le mois suivant.

BEGIN;

CREATE TABLE IF NOT EXISTS preparations_fiche (
    company_id  UUID PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
    demandee_le TIMESTAMPTZ NOT NULL DEFAULT now(),  -- premier mois encaissé
    infos       JSONB,                               -- réponses du client
    infos_le    TIMESTAMPTZ,
    prete_le    TIMESTAMPTZ                          -- en ligne sur Google
);

COMMIT;
