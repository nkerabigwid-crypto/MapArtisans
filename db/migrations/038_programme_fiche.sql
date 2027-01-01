-- 038 — Programme de corrections de la fiche Google.
--
-- Demandé par Déo le 01.01.2027 : « le programme, étape par étape, de comment il
-- sera mis en application ».
--
-- On ne garde QUE ce que le client coche lui-même (description, services…) :
-- Google ne nous montre pas ces points. Tout le reste est relu chez Google à
-- chaque scan, et ses conditions interdisent de le conserver.

BEGIN;

CREATE TABLE IF NOT EXISTS programme_taches (
    google_profile_id UUID NOT NULL REFERENCES google_profiles(id) ON DELETE CASCADE,
    tache             TEXT NOT NULL,
    faite_le          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (google_profile_id, tache)
);

COMMIT;
