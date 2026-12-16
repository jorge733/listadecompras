# Migración de Vercel a Cloudflare

**Migración completada (diciembre 2026).** El sitio se publica como **Cloudflare Worker con archivos estáticos**,
desplegado automáticamente desde la rama `main` (Workers Builds). Los archivos de Vercel ya se eliminaron.

| Antes (Vercel, eliminado)              | Ahora (Cloudflare)                                   |
|----------------------------------------|------------------------------------------------------|
| Archivos estáticos de la raíz          | Igual, servidos por Workers Static Assets            |
| `vercel.json` (rewrite `/l/:id`)       | `wrangler.jsonc` (`run_worker_first`)                |
| `api/compartir.js` (función Node)      | `worker/index.js` (misma lógica, en el Worker)       |

`.assetsignore` evita que se publiquen archivos internos (`worker/`, `wrangler.jsonc`, etc.).

## Pasos que se siguieron (referencia)

1. **Agregar el dominio a Cloudflare**: en el panel de Cloudflare → *Add a domain* → `listadecompras.website`.
   Cloudflare importa los registros DNS actuales. Revisa que estén los TXT de verificación
   (Google Search Console, Firebase, etc.) y luego cambia los *nameservers* en tu registrador
   por los que te indique Cloudflare.
2. **Conectar el repositorio** (despliegue automático en cada push):
   *Workers & Pages* → *Create* → *Import a repository* → `jorge733/listadecompras`.
   - Build command: *(vacío)*
   - Deploy command: `npx wrangler deploy`
   
   O bien, desde tu computador: `npm install` y luego `npx wrangler login` y `npm run deploy`.
3. **Dominios**: `wrangler.jsonc` ya declara `listadecompras.website` y `www.listadecompras.website`
   como *Custom Domains*; Cloudflare crea los registros DNS y el certificado al desplegar.
   Antes, borra en Cloudflare DNS los registros A/CNAME que apuntaban a Vercel para esos nombres.
4. **Firebase Auth**: en Firebase Console → Authentication → *Authorized domains*, agrega el
   subdominio `*.workers.dev` si quieres probar ahí antes del cambio de DNS (los dominios propios ya están).
5. **Verificar**: `/`, `/?id=CODIGO`, `/l/CODIGO?n=Nombre` (vista previa en WhatsApp),
   `/.well-known/assetlinks.json`, `/sw.js` y el login.
6. Cuando todo funcione en Cloudflare, **eliminar** `vercel.json` y `api/` y desconectar el proyecto en Vercel.

## Desarrollo local

```bash
npm install
npm run dev   # http://localhost:8787
```
