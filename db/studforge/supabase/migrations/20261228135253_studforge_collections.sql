-- Dedicated StudForge project only. This is private stock, never a public listing.
create table public.studforge_collections (
    owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
    revision integer not null default 1 check (revision > 0),
    stock jsonb not null check (
        stock @> '{"schema":"studforge-collection/1","source":"rebrickable"}' and
        stock ?& array['copies','lots'] and
        jsonb_typeof(stock->'copies') = 'array' and jsonb_typeof(stock->'lots') = 'array' and
        jsonb_array_length(stock->'copies') <= 2500 and jsonb_array_length(stock->'lots') <= 25000 and
        octet_length(stock::text) <= 5242880
    )
);
alter table public.studforge_collections enable row level security;
revoke all on public.studforge_collections from public, anon, authenticated;
grant select, insert(stock), update(stock,revision) on public.studforge_collections to authenticated;
create policy read_own on public.studforge_collections for select to authenticated
    using (owner = (select auth.uid()));
create policy add_own on public.studforge_collections for insert to authenticated
    with check (owner = (select auth.uid()) and revision = 1);
create policy change_own on public.studforge_collections for update to authenticated
    using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

create function public.studforge_check_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
    if new.revision is distinct from old.revision + 1 then
        raise exception 'Unexpected collection revision' using errcode = '40001';
    end if;
    return new;
end;
$$;
revoke execute on function public.studforge_check_revision() from public, anon, authenticated;
create trigger advance_revision before update on public.studforge_collections
    for each row execute function public.studforge_check_revision();
