# Lic. Flavia · Psicología Online

Aplicación web de gestión de turnos y seguimiento online (Vite + Firebase Auth + Cloud Firestore Enterprise + Firebase Hosting).

## Entornos

| Entorno | Rama Git | Target Firebase Hosting | URL | Build |
| --- | --- | --- | --- | --- |
| **Producción** | `main` | `prod` (`consejeriafamiliar-online`) | https://consejeriafamiliar-online.web.app | `dist/prod` |
| **Desarrollo** | `develop` | `dev` (`consejeriafamiliar-online-dev`) | https://consejeriafamiliar-online-dev.web.app | `dist/dev` |

> **Nota sobre Firestore:** Ambos entornos comparten el proyecto `lic-flavia-online` y la base `lic-flavia-db` mientras el proyecto esté en el plan gratuito Spark (que permite una sola base de datos). Si en el futuro habilitás Blaze y creás `lic-flavia-db-dev` (o un proyecto dev separado), solo tenés que actualizar `.env.development`. Para pruebas locales sin tocar datos en la nube, podés usar los emuladores de Firebase creando `.env.development.local` con `VITE_USE_EMULATORS=true`.

## Comandos principales

```bash
# Desarrollo local (usa .env.development)
npm run dev

# Compilar por entorno
npm run build:dev
npm run build:prod

# Despliegue manual a Firebase Hosting
npm run deploy:dev
npm run deploy:prod

# Desplegar reglas e índices de Firestore
npm run deploy:rules

# Emuladores locales de Firebase
npm run emulators
```

## Conectar con GitHub y activar deploys automáticos

1. Creá un repositorio vacío en GitHub (por ejemplo `lic-flavia-psicologia-online`) sin inicializar README ni `.gitignore`.
2. Conectá este repositorio local y subí ambas ramas:

```bash
git remote add origin https://github.com/<TU_USUARIO>/<TU_REPO>.git
git push -u origin main
git push -u origin develop
```

3. Configurá el secret `FIREBASE_SERVICE_ACCOUNT_LIC_FLAVIA_ONLINE` en GitHub (**Settings → Secrets and variables → Actions → New repository secret**):
   - En Firebase Console → **Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada** (descarga un JSON).
   - Pegá el contenido completo de ese JSON como valor del secret `FIREBASE_SERVICE_ACCOUNT_LIC_FLAVIA_ONLINE`.

A partir de ese momento:
- Cada `push` a **`develop`** compila `build:dev` y despliega automáticamente en `https://consejeriafamiliar-online-dev.web.app`.
- Cada `push` a **`main`** compila `build:prod` y despliega automáticamente en `https://consejeriafamiliar-online.web.app`.
- Cada **Pull Request** contra `develop` o `main` genera una URL de preview temporal por 7 días.
