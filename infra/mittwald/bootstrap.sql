\getenv restPass REST_PASS

create extension if not exists pgcrypto;

create role authenticator login noinherit password :'restPass';
create role anon nologin;
create role rapla_service nologin;

grant anon, rapla_service to authenticator;
revoke create on schema public from public;
