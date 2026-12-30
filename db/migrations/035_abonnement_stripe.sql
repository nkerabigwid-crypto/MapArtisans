-- 035 — Savoir QUEL abonnement Stripe est celui du client.
--
-- Changer de formule ouvre un nouvel abonnement chez Stripe. Sans ce numéro,
-- l'ancien continuait d'être prélevé à côté, et son arrêt aurait coupé le client
-- qui venait de payer plus cher.

BEGIN;

ALTER TABLE companies
    ADD COLUMN IF NOT EXISTS stripe_subscription_id VARCHAR(255);

COMMIT;
