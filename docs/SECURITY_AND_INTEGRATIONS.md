# EcoFusion — seguridad, cuenta e integraciones

## Cuenta y registro

- `/account` es una zona protegida: una persona no autenticada va a `/sign-in`.
- Después de autenticarse, si todavía no aceptó privacidad/términos, pasa a `/complete-account`.
- La aceptación se registra server-side en `user_consents` con versión, fecha, IP y user-agent.
- El alta por correo exige verificación de email de Firebase.
- Google usa OAuth de Firebase. El perfil puede mostrar la foto que entrega Google (`photoURL`) sin almacenar la imagen en MySQL.
- Un cliente con otra cuenta puede vincular Google desde Seguridad de cuenta mediante `linkWithPopup`; esto es una acción explícita del usuario.
- Cerrar sesión revoca la sesión server-side y elimina las cookies de sesión.

## Antiabuso

- El backend soporta Firebase App Check con reCAPTCHA Enterprise de forma opcional.
- Para activar enforcement después de registrar la clave de producción: `FIREBASE_APPCHECK_REQUIRED=true` en Render y `VITE_FIREBASE_RECAPTCHA_SITE_KEY` en el frontend.
- El frontend envía el token en `X-Firebase-AppCheck`; el backend lo valida con Firebase Admin.
- El login por teléfono usa reCAPTCHA de Firebase.
- La protección no se considera absoluta: se combinan autenticación, sesión server-side, CSRF, CORS, validación, rate limiting y auditoría.

## Privacidad

La política incorporada es un borrador operativo para la aplicación. Antes de producción comercial deben completarse los datos jurídicos reales del responsable (razón social, NIT, domicilio y canal de atención) y revisarse por asesoría legal. La estructura toma como referencia el régimen colombiano de protección de datos y la forma en que organizaciones publican su política y canales de derechos.

## Square

No se debe usar un enlace público fijo como `square.link/u/...` para representar cualquier reserva. El flujo de producción recomendado es:

1. Crear la reserva en FastAPI.
2. Crear un checkout de Square desde el backend para esa reserva, usando una `idempotency_key` única.
3. Guardar `payment_link.id`, `order_id` y el estado del pago en MySQL.
4. Redirigir al checkout alojado por Square.
5. Confirmar el pago desde los webhooks de Square; nunca confiar únicamente en la redirección del navegador.
6. Actualizar la reserva/factura cuando llegue `payment.updated` o el evento correspondiente.

## Aplicaciones externas de franRentCar

Las URLs de `franRentCar · Mi cuenta` y `franRentCar · Mis cobros` son aplicaciones separadas y no forman parte de EcoFusion. No se deben integrar como si fueran una API propia sin un contrato de integración/autorización. Si se desea usarlas juntas, la integración debe ser explícita (por ejemplo, un enlace de back-office o una API autenticada independiente).


## Producción actual y requisitos de apertura

- El backend se ejecuta en Render y el sitio/panel en Cloudflare Workers. El backend y ambos Workers implementan un secreto de origen privado (EDGE_GATE_SECRET); la protección solo está activa cuando el mismo secreto aleatorio está instalado en Render y en los bindings secretos de los dos Workers.
- En producción, configura ENVIRONMENT=production, FRONTEND_ORIGIN con la URL pública exacta, FRONTEND_ORIGINS con las URL pública y administrativa exactas, TRUSTED_HOSTS con el hostname de Render y EDGE_GATE_SECRET solo en Render/Workers.
- Las migraciones al iniciar son idempotentes: completan columnas de verificación de usuarios y ubicaciones de recogida/devolución en reservas sin borrar registros.
- Para enviar sin comprar un dominio propio, FRANKEY admite un remitente privado con Google Apps Script y MailApp: configura GOOGLE_APPS_SCRIPT_MAILER_URL y GOOGLE_APPS_SCRIPT_MAILER_SECRET en Render. El script se despliega desde el código de backend/scripts/google_apps_script_mailer y envía desde la cuenta Gmail que lo autoriza. Como alternativa, se puede usar Resend por HTTPS con un remitente verificado. Render aloja el backend, no es un servicio de correo; Render Free bloquea SMTP en 25, 465 y 587.
- Las notificaciones administrativas se consultan en la bandeja interna del panel. La interfaz no vuelve a solicitar permiso de notificaciones del navegador.
- Square se prepara primero en Sandbox con SQUARE_ACCESS_TOKEN, SQUARE_LOCATION_ID, SQUARE_ENVIRONMENT=sandbox, SQUARE_WEBHOOK_SIGNATURE_KEY y SQUARE_WEBHOOK_NOTIFICATION_URL. El webhook público es https://ecofusion-rentalcars2-0.onrender.com/api/v1/webhooks/square. Tras probarlo, el operador puede cambiar a credenciales de producción y SQUARE_ENVIRONMENT=production.
- Persona requiere PERSONA_API_KEY, PERSONA_INQUIRY_TEMPLATE_ID y PERSONA_WEBHOOK_SECRET, además de registrar https://ecofusion-rentalcars2-0.onrender.com/api/v1/webhooks/persona en Persona → Integration → Webhooks. Se debe probar primero con Sandbox y datos ficticios; el acceso a producción puede requerir aprobación y plan de Persona.
- No se deben habilitar reservas comerciales hasta que Square y Persona se configuren y sus webhooks se prueben en el entorno de producción correspondiente.
- Los datos legales del responsable del tratamiento deben ser reales (razón social, NIT, domicilio, correo/canal de privacidad, finalidades, tiempos de retención y mecanismo para ejercer derechos). El texto actual es un borrador y requiere revisión legal antes de recibir datos personales de clientes.
- El plan Free de Render no garantiza un servicio de backend siempre activo ni elimina los cold starts. Para disponibilidad comercial y pruebas de carga se debe aprobar un plan de servicio permanente y dimensionar la base de datos/respaldos.

- El relay privado de Gmail debe ejecutarse como el propietario del Apps Script y usar una clave aleatoria almacenada en Script Properties y en Render. No se debe guardar esa clave en GitHub ni mostrarla en el panel. Las cuentas Gmail personales tienen una cuota de Apps Script publicada de 100 destinatarios diarios; está sujeta a cambios y no es adecuada para envíos masivos.
