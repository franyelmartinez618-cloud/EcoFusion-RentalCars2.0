# Correo privado de FRANKEY usando Gmail

Esta opción permite enviar códigos de verificación, códigos de recuperación y contratos firmados **sin comprar un dominio ni usar SMTP**. El backend de Render llama a un pequeño Google Apps Script por HTTPS; el mensaje sale desde la cuenta Google que autoriza el script.

## Configuración (una sola vez)

1. Abre [Google Apps Script](https://script.google.com/home/projects/create) con la cuenta Gmail que quieres usar como remitente.
2. En el proyecto, reemplaza el contenido de `Code.gs` con el archivo [Code.gs del repositorio](../backend/scripts/google_apps_script_mailer/Code.gs). En Configuración del proyecto activa la opción para mostrar el archivo de manifiesto y reemplaza `appsscript.json` con el del repositorio.
3. Guarda y ejecuta `createFrankeyMailerSecret` una vez. Autoriza el permiso de envío de correo. En el registro de ejecución aparecerá una clave larga: cópiala en un lugar privado. **No la pegues en el código ni en GitHub.**
4. En **Implementar → Nueva implementación**, selecciona **Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**. Implementa y copia la URL que termina en `/exec`.
5. En [Render → Environment](https://dashboard.render.com/web/srv-db5f5j0473hc73auempg/env), agrega estas dos variables:
   - `GOOGLE_APPS_SCRIPT_MAILER_URL`: URL `/exec` de la aplicación web.
   - `GOOGLE_APPS_SCRIPT_MAILER_SECRET`: clave generada por `createFrankeyMailerSecret`.
6. Guarda y despliega. Vuelve a Seguridad en el panel FRANKEY. Cuando el estado muestre Gmail privado conectado, vincula el correo de recuperación y solicita un código de prueba.

## Seguridad

El proyecto guarda el secreto en **Script Properties**; Render guarda el mismo secreto como variable privada. El endpoint web es accesible por URL, pero no envía nada sin el secreto correcto. Nunca guardes la clave en este repositorio ni la compartas por chat.

El script usa `MailApp` y únicamente el permiso de envío `script.send_mail`; no lee la bandeja de entrada. También admite adjuntar el PDF firmado de alquiler.

## Límites

Las cuentas Gmail personales tienen una cuota publicada de **100 destinatarios por día** para Apps Script/MailApp. Google puede cambiar esas cuotas y bloquear temporalmente el envío al excederlas. Esta opción es para el volumen bajo de FRANKEY, pruebas y notificaciones; no para campañas masivas. Cada destinatario de un mensaje cuenta en la cuota.
