-- 036 — Payer à l'année, et arrêter les services de qui ne paie pas.
--
-- `plan_amount` reste un montant PAR MOIS : à l'année, c'est le douzième de ce
-- qui est payé. Le revenu mensuel de la console additionne cette colonne, et un
-- montant annuel l'aurait multiplié par douze.
--
-- `arret_signale_le` : le client et nous avons été prévenus de l'arrêt. Sert de
-- verrou, le planificateur passant toutes les cinq minutes.

BEGIN;

ALTER TABLE companies
    ADD COLUMN IF NOT EXISTS periode_facturation VARCHAR(4) NOT NULL DEFAULT 'mois'
        CHECK (periode_facturation IN ('mois', 'an')),
    ADD COLUMN IF NOT EXISTS arret_signale_le TIMESTAMPTZ;

-- Aucune échéance n'était jamais posée : un impayé gardait tout, pour toujours.
-- Ceux d'aujourd'hui reçoivent le délai entier, compté à partir de maintenant.
UPDATE companies
   SET grace_period_ends_at = now() + interval '7 days'
 WHERE subscription_status = 'past_due' AND grace_period_ends_at IS NULL;

COMMIT;
