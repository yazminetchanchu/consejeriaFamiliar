# Flavia Intorre · Terapia Familiar y Consejería Online

Aplicación web de gestión de turnos y seguimiento online (Vite + Firebase Auth + Cloud Firestore Enterprise + Firebase Hosting).

## Entornos independientes

Cada entorno cuenta con su propio proyecto Firebase, su propia autenticación (Firebase Auth), su propia base de datos **Cloud Firestore Enterprise** (`lic-flavia-db` en `nam5`) y su propio sitio de Firebase Hosting:

| Entorno | Rama Git | Proyecto Firebase | Base Firestore | URL | Build |
| --- | --- | --- | --- | --- | --- |
| **Producción** | `main` | `lic-flavia-online` (alias `prod`) | `lic-flavia-db` (`nam5`) | https://consejeriafamiliar-online.web.app | `dist/prod` |
| **Desarrollo** | `develop` | `lic-flavia-online-dev` (alias `dev`) | `lic-flavia-db` (`nam5`) | https://lic-flavia-online-dev.web.app | `dist/dev` |

> Para pruebas locales sin tocar la nube, podés usar los emuladores de Firebase creando `.env.development.local` con `VITE_USE_EMULATORS=true` y ejecutando `npm run emulators`.

## Comandos principales

```bash
# Desarrollo local (usa .env.development -> lic-flavia-online-dev)
npm run dev

# Compilar por entorno
npm run build:dev
npm run build:prod

# Despliegue manual a Firebase Hosting
npm run deploy:dev
npm run deploy:prod

# Desplegar reglas e índices de Firestore
npm run deploy:rules:dev
npm run deploy:rules:prod
npm run deploy:rules          # despliega en ambos entornos

# Despliegue completo (Hosting + Firestore + Auth)
npm run deploy:all:dev
npm run deploy:all:prod

# Emuladores locales de Firebase
npm run emulators
```

## Secrets de GitHub Actions

En el repositorio de GitHub (**Settings → Secrets and variables → Actions → New repository secret**), configurá ambos secrets con el JSON de cuenta de servicio de cada proyecto (**Firebase Console → Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada**):

1. `FIREBASE_SERVICE_ACCOUNT_LIC_FLAVIA_ONLINE` → clave privada del proyecto `lic-flavia-online` (usada en `main`).
2. `FIREBASE_SERVICE_ACCOUNT_LIC_FLAVIA_ONLINE_DEV` → clave privada del proyecto `lic-flavia-online-dev` (usada en `develop` y PR previews).

A partir de ese momento:
- Cada `push` a **`develop`** compila `build:dev`, despliega reglas/índices de Firestore y despliega Hosting en `https://lic-flavia-online-dev.web.app`.
- Cada `push` a **`main`** compila `build:prod`, despliega reglas/índices de Firestore y despliega Hosting en `https://consejeriafamiliar-online.web.app`.
- Cada **Pull Request** contra `develop` o `main` genera una URL de preview temporal por 7 días en `lic-flavia-online-dev`.
