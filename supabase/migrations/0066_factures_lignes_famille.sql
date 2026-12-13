-- ============================================================================
-- FACTURES : plusieurs lignes (article, quantité, prix unitaire) et facture
-- rattachée à une famille (visible et téléchargeable dans son espace famille).
-- ----------------------------------------------------------------------------
-- NON exécutée automatiquement : à lancer à la main dans le SQL Editor
-- Supabase, puis vérifier par un `select` indépendant. Idempotente.
--
--   lignes    : [{ designation, quantite, prix_unitaire_cents, total_cents }]
--               (null pour les factures d'avant : une seule ligne = l'objet)
--   family_id : famille cliente (facultatif), comme partenaire_id pour un
--               partenaire. La facture ne change pas si la famille change :
--               le nom et l'adresse du client restent copiés sur la facture.
-- ============================================================================

begin;

alter table factures_emises add column if not exists lignes jsonb;
alter table factures_emises add column if not exists family_id uuid references families(id) on delete set null;
create index if not exists idx_factures_emises_family on factures_emises(family_id);

-- Vérif après commit :
-- select count(*) from information_schema.columns
--   where table_name = 'factures_emises' and column_name in ('lignes', 'family_id');
--   attendu : 2

rollback;  -- <<< remplacer par "commit;" après relecture
