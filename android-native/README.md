# Empaquetado Nativo Android y Amazon Fire TV Stick (CineStream Vault)

Este paquete genera **un solo archivo `.apk` universal** compatible con:
- **Teléfonos y tablets Android** (Android 5.1 o superior, pantalla completa, rotación automática en video, bloqueador nativo de popups/anuncios y acceso a inicio de sesión con Google).
- **Amazon Fire TV Stick** (Lite, HD, 4K, 4K Max) y **Android TV** (aparece con su banner oficial en el menú principal, activa automáticamente el **Modo TV** y soporta el botón **Atrás** y **Menú** del control remoto).

---

## Opción 1 (Más fácil — Sin instalar nada en tu PC): Compilar APK en la nube con GitHub
1. Exporta este proyecto a un repositorio privado en tu cuenta de **GitHub** (botón de exportar/GitHub en AI Studio).
2. Entra a tu repositorio en GitHub → pestaña **Actions** → selecciona **Build Android & Fire TV Stick APK**.
3. Pulsa **Run workflow** (si ya publicaste La App en otra dirección, pégala en el campo `app_url`; si no, déjala por defecto).
4. En ~2 minutos descarga el archivo **`CineStream-Vault-Android-FireTV.apk`** desde **Artifacts**.

## Opción 2 (Local con Android Studio)
1. Abre la carpeta `android-native/` en **Android Studio**.
2. (Opcional) Edita `CINESTREAM_APP_URL` en `android-native/gradle.properties` si usas otro dominio.
3. En el menú superior selecciona **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. El instalador quedará en `android-native/app/build/outputs/apk/debug/app-debug.apk`.

---

## Cómo instalar el APK en tu Móvil y Fire TV Stick

### En Móvil Android
1. Pasa el archivo `CineStream-Vault-Android-FireTV.apk` a tu teléfono (o descárgalo desde tu navegador).
2. Ábrelo y permite **"Instalar aplicaciones de orígenes desconocidos"** si Android lo pide.
3. Abre **CineStream Vault** e inicia sesión con tu cuenta de Google en **Ajustes → Sincronización** para traer tus listas, sagas y progreso al instante.

### En Amazon Fire TV Stick
1. En el Fire Stick entra a **Configuración → Mi Fire TV → Opciones para desarrolladores** y activa **Apps de origen desconocido** (o *Instalar apps desconocidas* para **Downloader**).
2. Instala la app gratuita **Downloader** desde la tienda de Amazon, o envía el APK desde tu teléfono usando la app **Send Files to TV** / `adb install CineStream-Vault-Android-FireTV.apk`.
3. Abre **CineStream Vault** desde tus aplicaciones: el **Modo Fire Stick TV** se activará automáticamente.
4. *(Truco)* Pulsa el botón **Menú (≡)** del control remoto en cualquier momento si necesitas cambiar la URL del servidor sin reinstalar el APK.
