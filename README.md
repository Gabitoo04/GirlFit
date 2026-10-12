# GIRL FIT

Sistema de gestión para un gimnasio de mujeres: clientas, membresías, pagos, tienda, asistencia por
reconocimiento facial y página web pública con pagos en línea.

- **Sistema interno:** `frontend/` (personal del gimnasio, con login y permisos por perfil).
- **Página web pública:** `paginaweb/` (membresías, tienda, locales, entrenadoras).
- **Servidor:** `backend/` (Node.js + Express + MySQL).

Más detalle: [Manual de uso](documentacion/MANUAL_DE_USO.md) · [Informe técnico](documentacion/INFORME_TECNICO_2026-10-09.md) · [Cambios](documentacion/CAMBIOS_V3.2.md)

---

## 1. Requisitos

| Programa | Para qué |
|---|---|
| [Node.js](https://nodejs.org) 20 o superior | Ejecutar el servidor |
| [XAMPP](https://www.apachefriends.org) (solo MySQL) | Base de datos |
| [Git](https://git-scm.com) | Bajar el proyecto |

## 2. Instalación (una sola vez)

Todos los comandos se escriben en la terminal, **dentro de la carpeta del proyecto**.

**1. Bajar el proyecto e instalar las dependencias**
```
git clone https://github.com/Gabitoo04/GirlFit.git
cd GirlFit
npm install
```
`npm install` en la raíz instala también lo de `backend/`.

**2. Encender MySQL** en el panel de XAMPP (botón *Start* de MySQL).

**3. Crear la base de datos**

Con phpMyAdmin (`http://localhost/phpmyadmin`): crear la base `girlfit_db` con cotejamiento
`utf8mb4_general_ci` → pestaña *Importar* → elegir `documentacion/database.sql`.

O por terminal (PowerShell):
```
C:\xampp\mysql\bin\mysql.exe -u root --default-character-set=utf8mb4 -e "CREATE DATABASE girlfit_db CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci"
cmd /c "C:\xampp\mysql\bin\mysql.exe -u root --default-character-set=utf8mb4 girlfit_db < documentacion\database.sql"
```
> `database.sql` ya trae todas las tablas al día. **No** hay que aplicar las migraciones en una base nueva.

**4. Crear el archivo de configuración**

Copiar `backend/.env.example` como `backend/.env` y completar al menos:

| Variable | Valor |
|---|---|
| `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `root` / *(vacío en XAMPP)* / `girlfit_db` |
| `SESSION_SECRET` | Una clave larga al azar (**obligatoria**, 16+ caracteres) |

Para generar la clave:
```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
El resto (correo, Mercado Pago, consulta de DNI) es opcional; cada variable está explicada en `.env.example`.
**El `.env` nunca se sube a Git** (tiene claves).

**5. Crear el primer usuario Admin** (la base nueva no trae usuarios)
```
npm run crear-admin -- "Nombre Apellido" tucorreo@gmail.com TuClave2026
```

**6. (Opcional) Modelos de reconocimiento facial** — solo si se usará la asistencia facial (~200 MB):
```
npm run descargar-modelos
```
Se guardan en `backend/models-ia/` (no van en Git). Licencia de uso **no comercial**.

## 3. Arrancar

```
npm run dev
```

| Dirección | Qué es |
|---|---|
| http://localhost:3000/login | Sistema interno |
| http://localhost:3000/paginaweb/pages/index.html | Página web pública |

> Abrir siempre desde `localhost:3000` (con el servidor encendido), **no** con Live Server ni abriendo el
> HTML directo: el login, las membresías y la tienda necesitan el servidor.

## 4. Actualizar con los cambios del equipo

```
git pull
npm install
```
Si el cambio trae archivos nuevos en `documentacion/migraciones/`, aplicarlos en orden de fecha sobre tu
base (con `--default-character-set=utf8mb4`, si no las tildes se guardan dañadas). Si tu base no tiene
datos importantes, es más simple borrarla y volver al paso 3.

### Trabajo en equipo
- Cada integrante trabaja en **su rama** (ej. `pagina-web`), nunca directo en `main`.
- Al terminar algo: `git add .` → `git commit -m "qué cambió"` → `git push`, y luego un **Pull Request**
  hacia `main` en GitHub para revisarlo antes de unirlo.

## 5. Pruebas

```
npm test           # 110 pruebas de la API
npm run test:e2e   # 11 pruebas en el navegador (Edge o Chrome)
```
Usan una base aparte (`girlfit_test`) que se crea sola: **nunca tocan la base real**.

## 6. Problemas frecuentes

| Mensaje | Solución |
|---|---|
| `No se pudo conectar a MySQL` / `ECONNREFUSED` | Encender MySQL en XAMPP. |
| `Configuración incompleta en backend/.env` | Falta el `.env` o una variable obligatoria (paso 4). |
| `Unknown column ...` / `Table ... doesn't exist` | Tu base está desactualizada: aplicar las migraciones nuevas o recrearla (paso 3). |
| `Cannot find module ...` | Correr `npm install` en la raíz. |
| No puedo iniciar sesión en una base nueva | Crear el Admin (paso 5). |
| La asistencia facial no detecta | Descargar los modelos (paso 6). |
| MySQL de XAMPP no arranca ("shutdown unexpectedly") | El registro de InnoDB se dañó por un cierre brusco. Restaurar el último respaldo de `backups/` (se crea solo cada noche). **Para evitarlo:** antes de apagar o suspender la PC, doble clic en `apagar-mysql.bat` (el botón *Stop* de XAMPP cierra MySQL a la fuerza). |
