-- Run in a fresh disposable local PostgreSQL database only.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
    $$ select current_setting('request.jwt.claim.sub')::uuid $$;
grant usage on schema auth to authenticated;
insert into auth.users values ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb');
\ir ../../db/studforge/supabase/migrations/20261228135253_studforge_collections.sql
do $$ begin
    assert not has_table_privilege('anon','public.studforge_collections','SELECT');
    assert not has_column_privilege('authenticated','public.studforge_collections','owner','UPDATE');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
insert into public.studforge_collections(stock) values ('{"schema":"studforge-collection/1","source":"rebrickable","copies":[],"lots":[]}');
do $$ begin
    assert (select count(*) = 1 from public.studforge_collections);
    update public.studforge_collections set revision=2 where revision=1;
    assert found;
    update public.studforge_collections set revision=2 where revision=1;
    assert not found;
    begin
        update public.studforge_collections set stock='{}', revision=3;
        raise exception 'missing schema passed';
    exception when check_violation then null;
    end;
    begin
        update public.studforge_collections set revision=1;
        raise exception 'revision rewind passed';
    exception when serialization_failure then null;
    end;
end $$;
set local request.jwt.claim.sub='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
do $$ begin
    assert (select count(*) = 0 from public.studforge_collections);
    update public.studforge_collections set revision=3;
    assert not found;
end $$;
insert into public.studforge_collections(stock) values ('{"schema":"studforge-collection/1","source":"rebrickable","copies":[],"lots":[]}');
do $$ begin
    assert (select count(*) = 1 from public.studforge_collections);
    assert (select revision = 1 from public.studforge_collections);
end $$;
rollback;
