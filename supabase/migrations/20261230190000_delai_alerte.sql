-- Délai après lequel un crédit sans échéance est signalé en retard.
alter table public.commercants
  add column delai_alerte_jours integer not null default 30
    check (delai_alerte_jours between 1 and 365);
