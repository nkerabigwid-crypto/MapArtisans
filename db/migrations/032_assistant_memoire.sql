-- =============================================================================
-- 032 — Mémoire de l'assistant du site
-- =============================================================================
--
-- L'assistant ne savait que ce que l'artisan tapait dans un seul champ de
-- texte. Il lui manquait trois choses : des questions-réponses distinctes, ce
-- que dit déjà le site de l'entreprise, et la trace des questions restées sans
-- réponse, pour que l'artisan y réponde UNE fois.
--
-- AUCUNE CONVERSATION N'EST CONSERVÉE. Une question sans réponse est reformulée
-- par le modèle, sans nom ni numéro : c'est la question, pas le visiteur.

BEGIN;

CREATE TABLE IF NOT EXISTS assistant_faq (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    google_profile_id UUID NOT NULL REFERENCES google_profiles(id) ON DELETE CASCADE,
    question          VARCHAR(200) NOT NULL,
    -- NULL : question posée par un visiteur, en attente de l'entreprise.
    reponse           TEXT,
    -- Combien de fois elle a été posée sans réponse. Sert à l'ordre d'affichage.
    fois              INTEGER NOT NULL DEFAULT 1 CHECK (fois >= 1),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT assistant_faq_question_check CHECK (length(btrim(question)) >= 3)
);

-- La même question posée deux fois ne doit donner qu'une ligne : elle compte
-- double, elle ne s'affiche pas en double.
CREATE UNIQUE INDEX IF NOT EXISTS uq_assistant_faq_question
    ON assistant_faq (google_profile_id, lower(question));

ALTER TABLE assistant_settings
    ADD COLUMN IF NOT EXISTS site_url    VARCHAR(300),
    ADD COLUMN IF NOT EXISTS site_texte  TEXT,
    ADD COLUMN IF NOT EXISTS site_pages  INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS site_lu_le  TIMESTAMPTZ;

COMMENT ON TABLE assistant_faq IS
    'Questions-reponses de l''entreprise. reponse NULL = posee par un visiteur, a completer.';
COMMENT ON COLUMN assistant_settings.site_texte IS
    'Texte public du site de l''entreprise, relu a sa demande.';

COMMIT;
