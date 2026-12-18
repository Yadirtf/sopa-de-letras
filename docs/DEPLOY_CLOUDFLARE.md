# 🚀 Despliegue en Cloudflare + MongoDB Atlas (y APK)

WordHive corre completo en **un solo Worker de Cloudflare** (plan gratuito):

| Ruta | Qué es | Dónde está el código |
|------|--------|----------------------|
| `/` | Landing (React + Vite) | `web/` |
| `/jugar/` | Juego Flutter web | `app/` |
| `/api/v1/*`, `/socket.io/`, `/health` | Backend (API + tiempo real) | `backend/` |

El backend vive dentro de un **Durable Object** (`WordHiveHub`, con SQLite):
todos los jugadores se conectan a la misma instancia, que guarda salas,
sesiones y batallas en curso. Los datos permanentes (usuarios, sopas,
amigos, avisos, resultados) van a **MongoDB Atlas M0** (gratis).

```
Navegador / APK ──► Worker "creathorx" ──► archivos estáticos (/, /jugar/)
                         │
                         └─► Durable Object WordHiveHub ──► MongoDB Atlas
                              (API, WebSockets, SQLite)
```

Cada `push` a `main` publica todo con GitHub Actions (`.github/workflows/deploy-cloudflare.yml`).

---

## 1. MongoDB Atlas (base de datos)

1. Crea una cuenta en [cloud.mongodb.com](https://cloud.mongodb.com) y un clúster **M0 (Free)**. Elige una región cercana a tus jugadores.
2. **Database Access → Add New Database User**: usuario y contraseña (solo letras y números evita problemas en la URL). Rol: *Read and write to any database*.
3. **Network Access → Add IP Address → Allow access from anywhere (`0.0.0.0/0`)**. Cloudflare no tiene una IP fija, así que es necesario.
4. **Connect → Drivers** y copia la cadena: `mongodb+srv://USUARIO:CLAVE@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority&appName=wordhive`.
   Ese es el secreto **`MONGODB_URI`**. La base se llama `wordhive` (variable `MONGODB_DB` en `backend/wrangler.jsonc`); las colecciones e índices se crean solos.

## 2. Cloudflare (dónde se publica)

1. Crea una cuenta en [dash.cloudflare.com](https://dash.cloudflare.com). El plan **Free** basta.
2. **Account ID**: en *Workers & Pages* aparece a la derecha ("Account ID"). Es **`CLOUDFLARE_ACCOUNT_ID`**.
3. **API Token**: *My Profile → API Tokens → Create Token → plantilla "Edit Cloudflare Workers"* → *Account Resources: tu cuenta* → *Zone Resources: All zones* → crear. Copia el token: es **`CLOUDFLARE_API_TOKEN`** (solo se muestra una vez).
4. Abre una vez *Workers & Pages* para que Cloudflare te asigne el subdominio. La dirección queda `https://creathorx.TU-SUBDOMINIO.workers.dev` (el Worker se llama `creathorx`). El subdominio se cambia en *Workers & Pages → Account details → Subdomain* (lápiz); cámbialo **antes** del primer despliegue, porque la APK guarda la dirección.
5. Opcional, dirección propia (p. ej. `creathorx.com`): compra o agrega el dominio en Cloudflare y en *Workers & Pages → creathorx → Settings → Domains & Routes → Add → Custom domain*. Luego pon esa dirección en la variable `PUBLIC_URL`.

## 3. GitHub (secretos y variables)

En el repositorio: *Settings → Secrets and variables → Actions*.

**Secrets** (pestaña *Secrets*):

| Nombre | Obligatorio | Valor |
|--------|:-----------:|-------|
| `CLOUDFLARE_API_TOKEN` | ✅ | Token del paso 2.3 |
| `CLOUDFLARE_ACCOUNT_ID` | ✅ | Account ID del paso 2.2 |
| `MONGODB_URI` | ✅ | Cadena de Atlas del paso 1.4 |
| `JWT_SECRET` | ✅ | Texto aleatorio de 32+ caracteres (p. ej. `openssl rand -base64 48`). Si lo cambias, todos deben iniciar sesión de nuevo |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASS` `SMTP_FROM` | opcional | Correo de bienvenida y recuperación de PIN. Con Gmail: `smtp.gmail.com`, `465`, tu correo, una *contraseña de aplicación*, `WordHive <tu-correo@gmail.com>` |
| `FIREBASE_SERVICE_ACCOUNT` | opcional | Avisos push con la app cerrada (ver §5) |
| `GOOGLE_SERVICES_JSON` | opcional | Firebase en la APK (ver §5) |
| `FIREBASE_WEB_CONFIG` `FIREBASE_VAPID_KEY` | opcional | Avisos push en el navegador |
| `DATABASE_URL` | opcional | Solo para copiar los datos de la base PostgreSQL anterior (§6) |

**Variables** (pestaña *Variables*):

| Nombre | Valor |
|--------|-------|
| `PUBLIC_URL` | La dirección del Worker, p. ej. `https://creathorx.TU-SUBDOMINIO.workers.dev` (sale en el resumen del primer despliegue). La APK la usa para saber a qué servidor conectarse |

## 4. Publicar

- Automático: cada `push` a `main` que toque `backend/`, `web/` o `app/`.
- Manual: *Actions → Deploy Cloudflare → Run workflow*.

Al terminar, el resumen del job muestra la dirección y el resultado de `/health`.
Abre `https://creathorx.TU-SUBDOMINIO.workers.dev/health`: debe decir `"database": "ok"`.

**En local** (necesitas Node 22 y una MongoDB, por ejemplo la de Atlas):

```bash
cd web && npm ci && npm run build:site     # landing + juego en web/dist
cd ../backend && npm ci
cp .dev.vars.example .dev.vars             # pon tu MONGODB_URI y JWT_SECRET
npm run dev                                # http://localhost:8787
BASE_URL=http://127.0.0.1:8787 npm run test:e2e   # prueba de punta a punta
```

## 5. Avisos push (Firebase Cloud Messaging)

1. En [console.firebase.google.com](https://console.firebase.google.com) crea un proyecto (Analytics no hace falta).
2. **App Android** con el paquete `com.example.wordhive_app`. Descarga `google-services.json` y pégalo completo en el secreto **`GOOGLE_SERVICES_JSON`**.
3. **Backend:** *Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada*. Pega el JSON completo (o en base64) en el secreto **`FIREBASE_SERVICE_ACCOUNT`** y vuelve a desplegar. `/health` dirá `"push": "activo"`.

¿No llegan? Revisa `/health` (`push`), que la APK no tenga la advertencia *"APK sin avisos push"* en Actions, los permisos de notificación del teléfono y el ahorro de batería (Xiaomi, Huawei, Oppo, Samsung: *Batería → WordHive → Sin restricciones*).

## 6. Traer los datos de la base anterior (PostgreSQL de Render)

Solo si la base de Render sigue viva y quieres conservar usuarios y sopas:

1. En Render, base `wordhive-db` → *Connections* → copia la **External Database URL** y guárdala en el secreto **`DATABASE_URL`**.
2. *Actions → "Migrar datos de PostgreSQL a MongoDB" → Run workflow*. Se puede repetir sin duplicar nada.
3. Los PIN, sesiones nuevas y enlaces siguen funcionando: los ids y los hashes se copian tal cual.

## 7. APK (Android)

GitHub Actions compila la APK en cada `push` a `main` y la publica en *Releases → latest*.
Usa la variable `PUBLIC_URL` para saber a qué servidor conectarse.

En local: `cd app && flutter build apk --release --dart-define=PUBLIC_URL=https://creathorx.TU-SUBDOMINIO.workers.dev`
(o `.\build_apk.ps1 -PublicUrl https://creathorx.TU-SUBDOMINIO.workers.dev` en PowerShell).

## 8. Límites del plan gratuito (de sobra para empezar)

- Workers: 100.000 peticiones al día. Durable Objects: 100.000 peticiones y 13.000 GB-s al día (un objeto encendido las 24 h usa ~11.000), 5 GB de SQLite.
- Cada mensaje de WebSocket cuenta como 1/20 de petición. La presencia y los latidos viven en memoria para no gastar escrituras.
- MongoDB Atlas M0: 512 MB de datos.
