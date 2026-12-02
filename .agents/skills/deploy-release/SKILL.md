---
name: deploy-release
description: >-
  Protocolo obligatorio de verificación, empaquetado y despliegue seguro a producción para
  Evaluaciones UNITEPC (GitHub main -> GitLab develop + mensaje al administrador del servidor).
  Activar siempre que el usuario pida generar una nueva versión, subir a GitHub/GitLab,
  preparar un despliegue o redactar instrucciones de despliegue para el administrador.
---

# Protocolo de Despliegue Seguro — Evaluaciones UNITEPC

Este skill garantiza que cada nueva versión pase controles estrictos de Git, base de datos (Flyway) y compilación antes de llegar al servidor de producción, evitando caídas del backend o errores de despliegue.

## 1. Pre-flight de Git y Control de Scope

1. Ejecutar `git status --short` en `main` y verificar qué archivos están modificados (`M`), agregados (`A`) o sin seguimiento (`??`).
2. **No dejar cambios parciales sin stagear:** verificar explícitamente si todos los archivos modificados en `evaluaciones-backend/`, `evaluaciones-frontend/`, `evaluaciones-workers/`, `docker-compose.yml`, `.env.example` y `.gitignore` deben formar parte del release.
3. **Exclusión estricta de archivos de trabajo local:** jamás incluir en commits de producción ni en GitLab archivos temporales o de análisis (`*.xlsx`, `*.pdf`, `*.typ`, `*.png`, `*.py` en raíz, `scripts/`, `scratch/`, `manual_assets/`, `guia_assets/`, dumps `.txt`/`.json`).
4. **Separación de ramas:** confirmar que no existan cambios de funcionalidades excluidas o en desarrollo en otras ramas.
5. Sincronizar estado remoto antes de preparar la versión:
   - `git fetch origin`
   - `git fetch https://oauth2:8gTFQTqDFPxtVbr5yagy@git.unitepc.solutions/investigacion/sisa-evaluacion.git develop`

## 2. Auditoría Defensiva de Migraciones Flyway (Bloqueante)

Listar todas las migraciones nuevas (`V*__.sql`) respecto al último commit desplegado en GitLab `develop` y leer cada archivo completo.

**Checklist obligatorio por cada archivo `V*__.sql`:**
- [ ] **DDL idempotente:** usar `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.
- [ ] **Columnas `NOT NULL` en tablas existentes:** deben incluir un `DEFAULT` seguro para registros previos.
- [ ] **Cero IDs locales quemados:** prohibido hacer `INSERT` o `UPDATE` asumiendo registros de prueba del entorno local sin resguardo. Todo sembrado sobre tablas con clave foránea debe condicionarse con `AND EXISTS (SELECT 1 FROM <tabla_padre> WHERE id = ...)` y/o `ON CONFLICT DO NOTHING`.
- [ ] **Numeración limpia:** no duplicar prefijos de versión (`Vxx`) ni romper el orden secuencial esperado por Flyway.

Si una migración anterior falló en el servidor (dejando `success = false` en `flyway_schema_history`), incluir en el mensaje al administrador el comando `DELETE FROM flyway_schema_history WHERE version = '<N>';` antes de levantar el backend.

## 3. Verificación Real de Compilación y Pruebas (Bloqueante)

Antes de commitear la versión final o subir a GitLab, validar ambos componentes con resultados reales (exit code `0`):

1. **Frontend (Angular producción):**
   ```bash
   npm --prefix evaluaciones-frontend run build -- --configuration production
   ```
2. **Backend (Maven en Docker con Java 21):**
   ```bash
   docker run --rm -v "${PWD}/evaluaciones-backend:/app" -w /app maven:3.9.6-eclipse-temurin-21-alpine mvn test-compile
   ```
   Ejecutar además las pruebas unitarias afectadas por los cambios (`mvn test -Dtest=...`) y confirmar `BUILD SUCCESS`.

Si ocurre cualquier error de compilación o falla una prueba relevante, **detener el release**, corregir el problema y volver a compilar antes de continuar.

## 4. Versionado, Commit en GitHub y Empaquetado en GitLab

1. **Bump de versión:** incrementar la versión (`1.X.Y` -> `1.X.(Y+1)`) en:
   - `evaluaciones-backend/pom.xml`
   - `evaluaciones-frontend/package.json`
2. **Notas funcionales para el equipo (`docs/releases/V1.X.Y.md`):**
   - Generar el archivo `docs/releases/V1.X.Y.md` antecedido por la versión (`# EVALUACIONES V1.X.Y — Resumen Funcional de Cambios`) y la fecha de liberación.
   - Redactarlo en **lenguaje funcional y operativo** (evitando jerga técnica innecesaria como nombres de clases, DTOs o tablas), orientado a **desarrolladores, soporte técnico y capacitadores**:
     - **Nuevas funcionalidades:** qué puede hacer ahora el usuario, en qué módulo/pantalla y con qué rol.
     - **Mejoras y ajustes en flujos existentes:** qué comportamiento cambió respecto a versiones anteriores.
     - **Correcciones resueltas:** qué problema reportado quedó solucionado.
     - **Notas para Soporte y Capacitación:** puntos clave a tener en cuenta al capacitar o atender tickets (permisos requeridos, nuevos botones/pestañas, validaciones o mensajes esperados).
   - Incluir `docs/releases/V1.X.Y.md` en el commit de `main` (GitHub). *(No se copia a GitLab `develop`, que mantiene únicamente los directorios de producción).*
3. **Commit y push en `main` (GitHub):**
   - Stagear únicamente archivos de código/configuración de producción y `docs/releases/V1.X.Y.md`.
   - Usar Conventional Commits **sin** `Co-Authored-By` ni atribución de IA, incluyendo `(EVALUACIONES V1.X.Y)` en el mensaje.
   - Ejecutar `git push origin main`.
4. **Rama limpia de release hacia GitLab (`develop`):**
   - Crear rama temporal desde el `FETCH_HEAD` de GitLab `develop`:
     ```bash
     git checkout -b release-v1.X.Y FETCH_HEAD
     ```
   - Traer únicamente las rutas de producción desde `main`:
     ```bash
     git checkout main -- evaluaciones-backend evaluaciones-frontend evaluaciones-workers docker-compose.yml .env.example .gitignore
     ```
   - Verificar que el árbol de producción sea idéntico al de `main` (el comando no debe devolver diferencias):
     ```bash
     git diff main -- evaluaciones-backend evaluaciones-frontend evaluaciones-workers docker-compose.yml .env.example .gitignore
     ```
   - Commitear estrictamente con el mensaje:
     ```bash
     git commit -m "EVALUACIONES V1.X.Y"
     ```
   - Obtener el SHA completo (`git rev-parse HEAD`), subir a GitLab `develop`, volver a `main` y borrar la rama temporal:
     ```bash
     git push https://oauth2:8gTFQTqDFPxtVbr5yagy@git.unitepc.solutions/investigacion/sisa-evaluacion.git release-v1.X.Y:develop
     git checkout main
     git branch -D release-v1.X.Y
     ```

## 5. Detección Exacta de Servicios a Reconstruir

Inspeccionar el diff entre el commit previo de GitLab `develop` y el nuevo commit de release para determinar qué servicios incluir en `docker compose build --no-cache` y `up -d --force-recreate`:
- Cambios en `evaluaciones-backend/` -> `backend`
- Cambios en `evaluaciones-frontend/` -> `frontend`
- Cambios en `evaluaciones-workers/` -> `worker-typst` y/o `worker-omr`

Si hay nuevas funcionalidades que persisten archivos en `/app/storage`, verificar en `docker-compose.yml` que el volumen `./storage:/app/storage` esté montado y mencionarlo en las notas.

## 6. Formato Obligatorio del Mensaje para el Administrador

El mensaje debe ser puntual, directo y seguir exactamente esta estructura:
- **Nunca** usar `git pull` en el servidor (el servidor trabaja en `detached HEAD` mediante `git checkout --detach <SHA>`).
- **No** incluir bloques de zona horaria (`TZ`).
- Incluir solo los servicios que realmente cambiaron en `build --no-cache` y `up -d --force-recreate`.

```markdown
Inge, buenos días.

Por favor su apoyo con el despliegue de la versión **EVALUACIONES V1.X.Y** en el servidor:

* **Repositorio:** `sisa-evaluacion`
* **Rama:** `develop`
* **Versión:** `EVALUACIONES V1.X.Y`
* **Commit:** [<SHA_COMPLETO>](https://git.unitepc.solutions/investigacion/sisa-evaluacion/-/commit/<SHA_COMPLETO>)
* **SHA:** `<SHA_COMPLETO>`

### Pasos de Despliegue

```bash
git fetch --all --prune --tags
git checkout --detach <SHA_COMPLETO>
docker compose build --no-cache <servicios>
docker compose up -d --force-recreate <servicios>
sudo nginx -t
sudo systemctl reload nginx
docker compose ps
docker compose logs --tail=30 backend
```

> **Notas de despliegue:**
> * Conservar el archivo `.env` y la carpeta `./storage` existentes en el servidor.
> * No ejecutar `docker compose down -v` para preservar volúmenes y registros existentes.
> * [Si hay migraciones nuevas] Incluye las migraciones Flyway `Vxx__...sql` (se ejecutan automáticamente al iniciar `backend`). Confirmar en logs que se apliquen sin errores y que el contenedor figure `healthy`.
```
