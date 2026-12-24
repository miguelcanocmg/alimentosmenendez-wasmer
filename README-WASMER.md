# Desplegar Alimentos Menéndez en Wasmer Edge

Este paquete ya viene adaptado para correr en **Wasmer Edge** con Node.js/Express y **almacenamiento persistente en disco** (sin `@netlify/blobs`).

## Qué incluye
- `server.js`: Servidor Express que sirve `public/` y las rutas `/.netlify/functions/catalog`, `login` y `users`.
- `netlify/shared/storage.mjs`: Guarda productos, ajustes de tienda, usuarios y bitácora en archivos JSON dentro del volumen persistente (`/data`).
- `public/index.html`: Incluye el modal y botón de **Editar** producto (nombre, SKU, categoría, precios, unidades, stock e imagen).
- `app.yaml`: Configuración de Wasmer Edge con volumen persistente montado en `/data`.

## Pasos para desplegar

1. **Instala Wasmer CLI** (si aún no lo tienes):
   - En macOS/Linux: `curl https://get.wasmer.io -sSfL | sh`
   - En Windows (PowerShell): `iwr https://win.wasmer.io -useb | iex`

2. **Inicia sesión:**
   ```bash
   wasmer login
   ```

3. **Instala dependencias (opcional para probar local):**
   ```bash
   npm install
   npm start
   ```

4. **Configura `owner` en `app.yaml`** (opcional; `wasmer deploy` te pedirá tu cuenta si no está puesto):
   ```yaml
   owner: tu-usuario-de-wasmer
   ```

5. **Despliega en Wasmer Edge:**
   ```bash
   wasmer deploy
   ```

6. **Configura tus variables secretas de administración** en el panel de Wasmer Edge (o con CLI):
   - `AUTH_SECRET`: Una clave larga y aleatoria para firmar sesiones JWT.
   - `ADMIN_USERS`: Arreglo JSON con tus usuarios administradores, por ejemplo:
     ```json
     [{"usuario":"admin","nombre":"Administrador","rol":"admin","password":"TU_PASSWORD_SEGURA"}]
     ```

   Con CLI:
   ```bash
   wasmer app secrets create AUTH_SECRET "pon-aqui-una-clave-larga-aleatoria"
   wasmer app secrets create ADMIN_USERS '[{"usuario":"admin","nombre":"Administrador","rol":"admin","password":"TU_PASSWORD_SEGURA"}]'
   ```

## Notas importantes
- **Persistencia:** Los datos se guardan en `/data/nexabasto-catalog.json` dentro del volumen `data` definido en `app.yaml`. **No renombres ni borres el volumen `data`** en `app.yaml`, porque hacerlo elimina los datos guardados.
- **Migrar productos actuales de Netlify:** Antes de apagar Netlify, abre `https://TU-SITIO-NETLIFY/.netlify/functions/catalog` para guardar una copia de tus productos actuales y cargarlos en tu nueva tienda.
