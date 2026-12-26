-- Data ultimului contact: de aici se calculează ce așteaptă răspuns.
alter table public.applications add column touched_at date default current_date;
