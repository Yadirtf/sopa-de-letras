# WordHive Backend

## Stack
- Cloudflare Workers + Durable Objects (un objeto `WordHiveHub` corre toda la API y el tiempo real)
- TypeScript, Zod
- MongoDB Atlas (driver oficial `mongodb`)
- Tiempo real compatible con clientes Socket.IO v4 (servidor propio sobre WebSockets del Durable Object)
- Estado efimero (salas, sesiones, batallas) en el SQLite del Durable Object

## Clean Architecture
1. domain/ - Entidades, Value Objects, Interfaces (sin dependencias)
2. application/ - Use Cases, DTOs
3. infrastructure/ - MongoDB, almacen clave/valor, tiempo real, correo SMTP, push FCM
4. presentation/ - Controladores HTTP, rutas, composicion
5. platform/cloudflare/ - Worker, Durable Object y arranque

## Comandos
- `npm run dev` — backend + web en http://localhost:8787 (requiere `.dev.vars`, ver `.dev.vars.example`)
- `npm test` — pruebas unitarias; `npm run test:e2e` — prueba de punta a punta contra `BASE_URL`
- `npm run deploy` — publica en Cloudflare (normalmente lo hace GitHub Actions)

Guia de despliegue: `docs/DEPLOY_CLOUDFLARE.md`.
