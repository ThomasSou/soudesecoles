-- ============================================================================
-- FACTURES : série unique « F » pour toutes les factures à partir de décembre 2026.
-- ----------------------------------------------------------------------------
-- NON exécutée automatiquement : à lancer à la main dans le SQL Editor
-- Supabase, puis vérifier par un `select` indépendant (le « Success » de
-- l'éditeur peut être périmé). Idempotente.
--
-- La loi impose une numérotation unique, chronologique et continue ; plusieurs
-- séries sont permises mais pas obligatoires. Décision du bureau (13/12/2026) :
-- une seule série « F » (F2026-001, F2026-002…) pour tout (sapins,
-- partenariats, tables…). Les séries PA et MN restent en base pour les
-- factures déjà émises (PA2026-001, PA2026-002, MN2026-001), mais ne sont plus
-- proposées pour une nouvelle facture (colonne `active`).
-- ============================================================================

begin;

alter table facture_series add column if not exists active boolean not null default true;

insert into facture_series (code, libelle, ordre, active)
values ('F', 'Factures (série unique)', 0, true)
on conflict (code) do update set active = true, ordre = 0;

update facture_series set active = false where code in ('PA', 'MN');

-- Vérif après commit :
-- select code, libelle, ordre, active from facture_series order by ordre;
--   attendu : F actif (ordre 0) ; PA et MN inactifs

rollback;  -- <<< remplacer par "commit;" après relecture
