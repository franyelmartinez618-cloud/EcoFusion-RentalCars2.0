# Configuración de correo transaccional FRANKEY con Resend

FRANKEY utiliza **Resend** para enviar códigos de registro, códigos de recuperación, notificaciones y contratos de alquiler firmados en PDF. El backend llama a la API HTTPS de Resend; no utiliza SMTP.

## Requisito para enviar a clientes

Resend exige que el dominio del remitente esté verificado. Debes poder administrar el DNS del dominio y publicar los registros que Resend te entrega.

- En Resend, abre **Domains → Add Domain** e introduce un dominio o subdominio que ya controles.
- Publica en el proveedor DNS de ese dominio los registros que Resend muestre (incluidos los de autenticación DKIM/SPF aplicables).
- Vuelve a Resend y espera el estado **Verified**.
- No uses un dominio que no controlas. El host de la web `frankey-rentalscars.frankeyrcs.workers.dev` pertenece al espacio `workers.dev`; no puedes administrar sus registros DNS para verificarlo como dominio remitente.
- El remitente de prueba `onboarding@resend.dev` solo permite pruebas dirigidas al correo de la propia cuenta de Resend; no permite enviar códigos a clientes. Consulta https://resend.com/docs/guides/neon-integration.

No hace falta comprar un dominio para preparar el código. Para activar correos a clientes, sí hace falta disponer de un dominio cuyo DNS controles. Si ya tienes uno, puedes verificar un subdominio dedicado a los correos.

## Crear una clave limitada

1. En **Resend → API Keys**, crea una clave con permiso **Sending access**.
2. Restringe la clave al dominio verificado que usará FRANKEY.
3. Copia la clave directamente al campo secreto de Render. No la pegues en el repositorio, el frontend, el panel FRANKEY ni el chat.

Resend recomienda **Sending access** para aplicaciones que solo envían mensajes, porque la clave no puede leer correos, contactos ni administrar otros recursos: https://resend.com/docs/dashboard/api-keys/permissions.

## Variables de Render

En el servicio backend de Render, agrega o actualiza estas variables:

| Variable | Valor |
| --- | --- |
| `RESEND_API_KEY` | La clave **Sending access** creada en Resend (guardar como secreto). |
| `RESEND_FROM_EMAIL` | Una dirección del dominio verificado, por ejemplo `reservas@tu-dominio-verificado.com`. Sustituye el ejemplo por una dirección real del dominio verificado. |
| `RESEND_FROM_NAME` | `Frankey RentalsCars`. |

No reemplaces las demás variables de Render. Guarda los cambios y despliega el backend.

## Verificación en FRANKEY

1. Abre **Panel administrativo → Seguridad**.
2. Confirma que el correo transaccional aparezca como **Resend conectado**.
3. Vincula el correo de recuperación y solicita un código.
4. Comprueba que llegue el mensaje y completa la verificación.
5. Prueba después un correo de cliente de prueba y el envío de un contrato firmado PDF.

Si Resend rechaza el mensaje, revisa el evento de envío en Resend y los logs del servicio Render. Los errores comunes son una clave incorrecta, que el dominio aún no esté verificado o que `RESEND_FROM_EMAIL` no pertenezca al dominio exacto autorizado por la clave.

## Seguridad

- La clave de Resend se guarda solo en Render.
- No la escribas en código, en variables `VITE_*`, en GitHub ni en mensajes.
- La clave debe tener solo permiso de envío y, si es posible, estar restringida al dominio usado por FRANKEY.
