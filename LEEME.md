# Control Carwash: cómo ponerla a funcionar

Es una app web que se instala en el teléfono como si fuera una app normal. Tiene dos modos:

- **Trabajador:** marca la entrada, el almuerzo y la salida (cada una con foto, hora y ubicación), registra cada lavado (vehículo, tipo de lavado y de 3 a 4 fotos), toma las fotos del local a las horas que tú definas, lleva el **inventario** (niveles de shampoo, silicón, cera, etc. y cantidad de trapos, pinos...) y puede reportar un derrame o desperdicio. También ve su **meta de lavados del día** y su **pago estimado**.
- **Dueño:** ve por día los lavados con sus fotos, el ingreso, las horas de entrada y salida, las alertas (llegó tarde, marcó lejos del local, faltó una foto del local, subió una foto vieja de la galería, almorzó de más), el **inventario** y su historial de movimientos/derrames, y una pestaña de **Salarios**: cuánto gana cada trabajador ese día (sueldo + bono si llega a la meta − multas), con un botón para agregarle una multa (por ejemplo, llegar tarde).

Si no hay señal, todo se guarda en el teléfono y se sube solo cuando vuelve el internet.

---

## Paso 1. Probarla (5 minutos, sin crear nada)

Sin configurar nada funciona en **modo de prueba**: los datos se guardan solo en ese teléfono.
PIN de prueba: trabajador **1234**, dueño **4321**.

## Paso 2. Crear la base de datos gratis (Supabase, unos 10 minutos)

1. Entra a https://supabase.com y crea una cuenta gratis. Luego crea un **New project**: ponle de nombre `carwash`, inventa una contraseña y guárdala, y como región elige la más cercana (por ejemplo, East US).
2. En el menú de la izquierda abre **SQL Editor**, luego **New query**. Pega todo el contenido de `supabase.sql` y toca **Run**.
   - Si ya tenías la base de datos creada de antes (de una versión anterior de la app), vuelve a pegar `supabase.sql` completo y toca **Run** de nuevo: las líneas usan `if not exists`, así que no borra nada, solo agrega las tablas nuevas de inventario y multas.
3. Ve a **Project Settings > API** (o **Data API / API Keys**) y copia:
   - **Project URL** (algo como `https://abcd1234.supabase.co`)
   - La clave **anon public** (o **publishable**)
4. Abre `config.js` y pega esos dos valores entre las comillas.

## Paso 3. Publicarla en internet gratis (GitHub Pages)

La cámara y el GPS solo funcionan si la página está en internet con `https`.

1. Sube esta carpeta a un repositorio de GitHub (por ejemplo `control-carwash`).
2. En el repositorio, abre **Settings > Pages**. En **Source** elige **Deploy from a branch**, luego la rama **main** y la carpeta **/ (root)**, y toca **Save**.
3. En uno o dos minutos queda en `https://TU-USUARIO.github.io/control-carwash/`.

Cada vez que subas un cambio (`git push`), la página se actualiza sola.

Nota: en una cuenta gratis, GitHub Pages solo funciona si el repositorio es **público**. Eso está bien, porque no hay contraseñas en el código: la clave de Supabase que va en `config.js` es la pública, la misma que cualquiera vería al abrir la página. Los PIN no están en el código; se guardan en Supabase.

## Paso 4. Instalarla en el teléfono del trabajador

1. Abre el enlace en **Chrome** (en Android) o **Safari** (en iPhone).
2. En el menú ⋮, toca **Agregar a pantalla principal** o **Instalar app**.
3. La primera vez, acepta los permisos de **cámara** y **ubicación**.

## Paso 5. Ajustes iniciales (haz esto tú, como dueño)

Entra como dueño, abre **Ajustes** y:

1. **Cambia los dos PIN**. Los de fábrica los conoce cualquiera que lea este archivo.
2. Pon tus precios reales por tipo de lavado y vehículo.
3. Pon tu horario y las horas de las fotos del local.
4. **Estando dentro del local**, toca **Usar mi ubicación actual** y luego **Guardar**. Desde ese momento cada entrada o salida marcada a más de 150 m del local te aparece como alerta.
5. Revisa los **Productos de inventario** (agrega o quita los que uses) y pon la **meta de lavados al día**, el **bono** por cumplirla y el **sueldo fijo por día**.

---

## Cómo controla las trampas

- **La hora y la fecha van impresas en cada foto**, y el servidor anota además cuándo la recibió.
- **Fotos de galería:** si la foto no se tomó en el momento (tiene más de 15 minutos), te aparece la alerta.
- **Ubicación:** cada entrada, almuerzo, foto del local y salida guarda dónde estaba el teléfono. En **Asistencia** tienes un enlace al mapa.
- **No se puede borrar:** desde la app nadie puede borrar ni cambiar un registro. Solo tú, desde Supabase.
- **Cuadre de caja:** el resumen te dice cuánto debería haber según los lavados registrados. Compáralo con la caja.

## Lo que hay que saber (seguridad básica)

Es un sistema sencillo para empezar, no de banco:

- El PIN solo evita que alguien entre por error. Una persona con conocimientos técnicos y el enlace podría leer los registros, así que **no compartas el enlace** fuera del negocio.
- Las fotos se guardan en una carpeta pública con nombres imposibles de adivinar.
- El plan gratis de Supabase da 1 GB para fotos. Cada foto pesa unos 150 KB, así que alcanza para unas 6,000 fotos (un par de meses con 3 fotos por carro). Cuando se llene, borra los meses viejos en **Storage > fotos** o paga el plan de $25 al mes.

Cuando crezcas a más trabajadores o sucursales, conviene pasar a usuarios con contraseña de verdad y un panel por sucursal.
