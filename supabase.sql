-- Pegar todo esto en Supabase > SQL Editor > New query > Run (una sola vez).

create table if not exists eventos (
  id uuid primary key,
  hora timestamptz not null,
  recibido timestamptz not null default now(),
  tipo text not null,            -- entrada, almuerzo_salida, almuerzo_regreso, local, salida
  trabajador text,
  lat double precision,
  lng double precision,
  precision_m integer,
  distancia_m integer,
  foto text,
  alertas text,
  nota text
);

create table if not exists lavados (
  id uuid primary key,
  hora timestamptz not null,
  recibido timestamptz not null default now(),
  trabajador text,
  vehiculo text,
  paquete text,
  precio numeric(8,2),
  placa text,
  fotos text[],
  alertas text,
  nota text
);

create table if not exists config (
  id integer primary key,
  datos jsonb not null
);

-- Inventario: nivel actual de cada producto (shampoo, silicón, cera, trapos, etc.)
create table if not exists inventario (
  id integer primary key,
  datos jsonb not null
);

-- Historial de cambios de inventario: ajustes de nivel y reportes de derrame/desperdicio
create table if not exists inv_mov (
  id uuid primary key,
  hora timestamptz not null,
  trabajador text,
  producto text,
  tipo text,            -- ajuste, derrame
  valor numeric,
  nota text
);

-- Multas que el dueño le pone a un trabajador en un día
create table if not exists multas (
  id uuid primary key,
  hora timestamptz not null,
  dia text not null,    -- día al que se aplica (YYYY-MM-DD), puede ser distinto a "hora"
  trabajador text,
  monto numeric(8,2),
  motivo text
);

create index if not exists eventos_hora on eventos (hora);
create index if not exists lavados_hora on lavados (hora);
create index if not exists inv_mov_hora on inv_mov (hora);
create index if not exists multas_dia on multas (dia);

alter table eventos   enable row level security;
alter table lavados   enable row level security;
alter table config    enable row level security;
alter table inventario enable row level security;
alter table inv_mov   enable row level security;
alter table multas    enable row level security;

-- Permisos de la app (los proyectos nuevos de Supabase no los dan solos)
grant usage on schema public to anon;
grant select, insert on public.eventos, public.lavados, public.inv_mov, public.multas to anon;
grant select, insert, update on public.config, public.inventario to anon;

-- La app puede agregar y leer registros, pero NO puede borrarlos ni cambiarlos.
create policy "app agrega eventos" on eventos for insert to anon with check (true);
create policy "app lee eventos"    on eventos for select to anon using (true);
create policy "app agrega lavados" on lavados for insert to anon with check (true);
create policy "app lee lavados"    on lavados for select to anon using (true);
create policy "app lee config"     on config  for select to anon using (true);
create policy "app crea config"    on config  for insert to anon with check (id = 1);
create policy "app cambia config"  on config  for update to anon using (id = 1);
create policy "app lee inventario"    on inventario for select to anon using (true);
create policy "app crea inventario"   on inventario for insert to anon with check (id = 1);
create policy "app cambia inventario" on inventario for update to anon using (id = 1);
create policy "app agrega inv_mov" on inv_mov for insert to anon with check (true);
create policy "app lee inv_mov"    on inv_mov for select to anon using (true);
create policy "app agrega multas"  on multas for insert to anon with check (true);
create policy "app lee multas"     on multas for select to anon using (true);

-- Carpeta para las fotos
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true)
on conflict (id) do nothing;
create policy "app sube fotos" on storage.objects for insert to anon with check (bucket_id = 'fotos');
