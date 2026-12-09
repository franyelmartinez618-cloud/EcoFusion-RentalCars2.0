import { useApp } from "../../context/AppContext";
import { Link } from "../../utils/router";
import PageShell from "../../components/PageShell/PageShell";
import "../SimplePages.css";

// Publish clear, service-specific policies without promising that no provider ever processes data.
const content = {
    es: {
        privacy: {
            title: "Política de privacidad",
            eyebrow: "PRIVACIDAD Y PROTECCIÓN DE DATOS",
            intro: "En Frankey RentalsCars tratamos la información personal para crear cuentas, gestionar reservas y prestar atención al cliente. No vendemos datos personales ni entregamos listas de clientes para la publicidad de otras empresas.",
            sections: [
                ["Aviso en el momento de la recogida", "Antes de cargar una licencia de conducir, identificación oficial o pasaporte, se recogen datos de cuenta y contacto; imágenes y números de documentos; resultados de verificación de identidad y elegibilidad; datos de reserva, vehículo, recogida y devolución; referencias de pago; e información técnica como IP, navegador/dispositivo y registros de seguridad. Se usan para autenticar la cuenta, verificar identidad y habilitación para conducir, gestionar reservas y alquileres, conciliar pagos, prevenir fraude y cumplir obligaciones legales, de seguro y seguridad. Google Maps Platform/Places puede recibir los términos de búsqueda de ubicación y los Place IDs seleccionados para validar los lugares de recogida y devolución en California. Este flujo no utiliza imágenes de documentos de identidad para publicidad. La calificación de otras divulgaciones a proveedores como venta o intercambio bajo la CCPA depende de los contratos y configuraciones reales; el operador debe verificarlos y ofrecer el aviso y la opción de exclusión que correspondan antes de habilitar una práctica que active esas obligaciones. Los archivos originales de identidad se conservan durante la revisión y los alquileres vinculados, y por más tiempo solo si existe un incidente, reclamación, requisito de seguro u obligación legal documentada; cuando esas necesidades terminan, deben eliminarse o desidentificarse de forma segura. Los registros de reserva, contrato, pago, recibo e impuestos se conservan durante los plazos legales, contables, de seguro y reclamación aplicables. Los derechos CCPA/CPRA se aplican solo cuando el negocio y el consumidor están dentro del alcance de esa ley."],
                ["Responsable y contacto", "Frankey RentalsCars es la marca que opera este sitio. La razón social y el domicilio del arrendador deben aparecer en el contrato y en la constancia de privacidad. Para solicitudes de acceso, corrección o eliminación, utiliza el formulario de Contacto e incluye SOLICITUD DE PRIVACIDAD en el mensaje. No adjuntes documentos de identidad, contraseñas ni códigos."],
                ["Información que podemos tratar", "Nombre, correo electrónico, teléfono, datos de acceso y perfil, preferencias de idioma y tema, solicitudes de soporte, reservas, fechas y ubicaciones de recogida y devolución, información del vehículo, estado e identificadores de pago y registros de seguridad. Para verificar identidad y elegibilidad de alquiler podemos recibir fotografías o archivos de la licencia de conducir, del frente y reverso de una identificación estatal u oficial, o de la página de datos de un pasaporte. Los números de licencia, identificación estatal y pasaporte se consideran información personal sensible cuando aplica la CCPA/CPRA."],
                ["Para qué utilizamos la información", "Crear y proteger cuentas; verificar correo o teléfono cuando corresponda; gestionar reservas, pagos, recogidas y devoluciones; responder consultas; prevenir fraude, abuso y accesos no autorizados; mantener la seguridad técnica; cumplir obligaciones legales y atender solicitudes de los titulares."],
                ["Venta, intercambio y publicidad", "Este flujo no utiliza imágenes de documentos de identidad para publicidad y el código frontend revisado no contiene una integración configurada de píxeles publicitarios. Google Maps Platform/Places recibe términos de búsqueda de ubicación y Place IDs seleccionados para localizar recogida/devolución. La calificación de otras divulgaciones a proveedores como venta o intercambio bajo la CCPA depende de los contratos y configuraciones reales; el operador debe verificarlos y ofrecer el aviso y la opción de exclusión que correspondan antes de habilitar una práctica que active esas obligaciones. Cualquier comunicación comercial debe respetar las preferencias y autorizaciones aplicables; el consentimiento para recibir novedades es separado y voluntario."],
                ["Proveedores que prestan el servicio", "Firebase presta autenticación; Google Maps Platform/Places permite buscar y validar los lugares de recogida y devolución seleccionados; Cloudflare distribución y seguridad; Render aloja la aplicación y la base de datos; Square procesa pagos si está habilitado; Persona solo si se activa la verificación externa; y Brevo, Resend o Sender únicamente cuando se configuran para correo transaccional. El proveedor de correo puede procesar el correo del destinatario y el PDF del contrato firmado, pero no recibe los archivos originales de identidad por este flujo. Cada proveedor recibe solo los datos necesarios para su función y puede operar sistemas fuera de California o Estados Unidos."],
                ["Pagos y verificación de identidad", "Los pagos se gestionan mediante el proveedor disponible en el flujo de reserva. Frankey RentalsCars recibe los identificadores y estados necesarios para conciliar la operación; nunca solicita que compartas por teléfono o WhatsApp el número completo de tu tarjeta ni códigos bancarios. Los documentos de identidad se cargan en un canal autenticado, se almacenan cifrados y solo pueden abrirlos administradores autorizados para revisar la solicitud. Se utilizan para comprobar identidad, vigencia de la licencia y elegibilidad de alquiler; no se publican ni se usan para publicidad. Si se activa un proveedor externo de verificación, se informará antes de continuar."],
                ["Conservación y acceso interno", "Los datos de cuenta y contacto se conservan mientras la cuenta esté activa y el tiempo necesario para cerrarla, protegerla o investigar su uso. Los archivos originales de identidad se conservan durante la verificación y los alquileres vinculados, y por más tiempo solo si existe un incidente, reclamación, requisito de seguro u obligación legal documentada; cuando esas necesidades terminan, deben eliminarse o desidentificarse de forma segura. Los registros de reservas, contratos, pagos, recibos e impuestos se conservan durante los plazos legales, contables, de seguro y reclamación aplicables. Los registros de seguridad y soporte se conservan mientras sean necesarios para investigar incidentes, resolver solicitudes y preservar pruebas pertinentes. El acceso se limita al personal autorizado."],
                ["Seguridad", "El servicio utiliza autenticación, sesiones protegidas del servidor, controles contra solicitudes no autorizadas, validación de entradas, restricciones de acceso administrativo, registros de auditoría y límites de tráfico. Aplicamos medidas razonables para reducir riesgos, pero ningún servicio conectado a Internet puede garantizar seguridad absoluta."],
                ["Tus derechos y cómo ejercerlos", "Cuando la CCPA/CPRA sea aplicable, puedes tener derechos de acceso, corrección, eliminación, información sobre divulgaciones, oposición a venta/intercambio y limitación de ciertos usos de información sensible, sujetos a umbrales y excepciones legales. Envía una solicitud mediante el formulario de Contacto e incluye “SOLICITUD DE PRIVACIDAD” en tu mensaje. No incluyas contraseñas ni archivos de identidad en ese formulario."],
                ["Transferencias y servicios externos", "Los proveedores de tecnología pueden procesar información en centros de datos situados fuera de tu estado o país. Cuando esto ocurra, el tratamiento se rige por las condiciones del proveedor y las salvaguardas que exija la normativa aplicable. Al abrir WhatsApp, llamadas, servicios de pago o verificaciones externas, también se aplican las políticas del proveedor correspondiente."],
                ["Menores de edad", "El sitio no está diseñado para que menores creen cuentas o contraten alquileres por su cuenta. No envíes datos de menores salvo que el proceso y la ley aplicable lo permitan."]
            ],
            closing: "Esta política describe el tratamiento asociado al sitio y sus funciones. Las condiciones específicas del alquiler, la identidad legal del arrendador y cualquier requisito adicional se facilitarán en la documentación contractual correspondiente."
        },
        terms: {
            title: "Términos y condiciones",
            eyebrow: "CONDICIONES DE USO Y ALQUILER",
            intro: "Estos términos explican las reglas básicas para utilizar el sitio Frankey RentalsCars, crear una cuenta y solicitar un vehículo. Las condiciones particulares de cada alquiler se muestran en la información de la reserva y en el contrato aplicable.",
            sections: [
                ["Uso del sitio", "Utiliza la plataforma de forma legal y proporciona información correcta. No intentes interferir con el servicio, acceder a cuentas ajenas, probar credenciales de terceros, automatizar solicitudes abusivas ni extraer información mediante medios no autorizados."],
                ["Cuenta y seguridad", "Cada usuario debe proteger sus credenciales, mantener actualizados sus datos y avisar si sospecha que alguien ha accedido a su cuenta. Frankey RentalsCars puede solicitar verificaciones adicionales o limitar temporalmente operaciones cuando existan señales de fraude, riesgo o uso indebido."],
                ["Requisitos para alquilar", "La persona que conduzca debe cumplir los requisitos legales y contractuales que se indiquen para el vehículo y la jurisdicción de alquiler, incluida la documentación válida que se solicite. Los requisitos concretos se deben revisar antes de confirmar la reserva."],
                ["Disponibilidad y reservas", "Consultar un vehículo o enviar una solicitud no garantiza por sí solo que exista una reserva confirmada. La disponibilidad, las fechas, el lugar de recogida y la devolución quedan sujetos a validación y a la confirmación que emita el sistema o Frankey RentalsCars."],
                ["Precio y pagos", "El precio mostrado debe revisarse junto con el período, la moneda, los impuestos, los servicios adicionales y cualquier importe aplicable antes de completar el pago. Los pagos electrónicos se gestionan mediante el proveedor indicado en el proceso. No compartas contraseñas, códigos de un solo uso ni datos completos de tarjeta con personal de soporte."],
                ["Identidad y prevención del fraude", "Frankey RentalsCars puede solicitar una licencia de conducir y una identificación oficial para validar una reserva y reducir riesgos. Si presentas una cédula o identificación estatal, carga el frente y el reverso; si presentas pasaporte, carga la página de datos. Los archivos se procesan de forma privada y se almacenan cifrados."],
                ["Entrega, uso y devolución", "El vehículo debe utilizarse conforme al contrato, a las normas de tránsito y a las instrucciones de recogida y devolución. Antes de aceptar el alquiler, revisa el estado del vehículo, las fechas, el lugar de entrega y devolución, la política de combustible, kilometraje, cobertura, depósito y cualquier cargo que resulte aplicable."],
                ["Cambios, cancelaciones y reembolsos", "Las reglas de modificación, cancelación, devolución de importes y posibles cargos dependen de la tarifa y del contrato correspondiente. Deben revisarse antes de confirmar el pago. Para aclarar una condición que no aparezca en pantalla, contacta con Frankey RentalsCars antes de continuar."],
                ["Suspensión por abuso", "Podemos bloquear temporalmente sesiones o solicitudes que generen tráfico abusivo, intentos repetidos de acceso, fraude, suplantación o riesgo para otras personas o para la plataforma. Las medidas de seguridad no sustituyen la revisión de una incidencia legítima."],
                ["Disponibilidad del servicio y cambios", "Trabajamos para mantener el sitio disponible y actualizado, pero pueden existir interrupciones por mantenimiento, proveedores externos o incidencias. Las modificaciones de estos términos se publicarán en esta página y no alterarán retroactivamente las condiciones de una reserva ya aceptada, salvo obligación legal."]
            ],
            closing: "La documentación específica de cada alquiler prevalece para los detalles particulares del vehículo, los importes y las obligaciones de recogida y devolución. Lee esos documentos antes de pagar o retirar el vehículo."
        },
        cookies: {
            title: "Política de cookies y almacenamiento",
            eyebrow: "TECNOLOGÍAS DEL SITIO",
            intro: "Frankey RentalsCars utiliza almacenamiento del navegador y tecnologías técnicas necesarias para que el sitio funcione, recuerde preferencias y proteja las sesiones.",
            sections: [
                ["Sesión y seguridad", "La plataforma utiliza cookies de sesión protegidas para mantener el acceso y validar solicitudes. No elimines las cookies de sesión mientras realizas una reserva o una operación autenticada."],
                ["Preferencias", "El idioma, el tema visual y algunas preferencias de interfaz pueden guardarse en el almacenamiento local del navegador para conservar tu configuración."],
                ["Autenticación", "Firebase Authentication puede utilizar cookies o almacenamiento propio para iniciar y mantener sesiones y completar los métodos de acceso que el usuario elija."],
                ["Seguridad y alojamiento", "Cloudflare y otros proveedores de infraestructura pueden utilizar tecnologías técnicas para distribuir el contenido, detectar abuso y mantener el sitio disponible."],
                ["Control del navegador", "Puedes borrar cookies y almacenamiento desde la configuración del navegador. Al hacerlo, puede que debas iniciar sesión de nuevo o volver a elegir tus preferencias. Bloquear tecnologías necesarias puede impedir que algunas funciones trabajen correctamente."],
                ["Tecnologías de terceros", "Al abrir WhatsApp, servicios de pago o verificación de identidad, pasas a servicios externos que pueden utilizar sus propias cookies y tecnologías. Consulta sus políticas antes de utilizarlos."]
            ],
            closing: "No describimos como necesarias tecnologías publicitarias que no forman parte de las funciones actuales del sitio. Esta política se actualizará si se incorporan nuevas herramientas."
        }
    },
    en: {
        privacy: {
            title: "Privacy Policy",
            eyebrow: "PRIVACY AND DATA PROTECTION",
            intro: "Frankey RentalsCars processes personal information to create accounts, manage reservations and provide customer support. We do not sell personal data or provide customer lists for other companies' advertising.",
            sections: [
                ["Notice at Collection", "Before you upload a driver's licence, government ID or passport, we collect account/contact identifiers; document images and identification numbers; identity and eligibility results; reservation, vehicle, pickup and return details; payment references; and technical data such as IP address, browser/device information and security logs. We use these data to authenticate your account, verify identity and driving eligibility, manage reservations and rentals, reconcile payments, prevent fraud, and meet legal, insurance and safety duties. Google Maps Platform/Places may receive location-search terms and selected Place IDs to validate California pickup and return locations. This application workflow does not use identity-document images for advertising. Whether any provider disclosure constitutes a sale or sharing under the CCPA depends on actual provider contracts and settings; the operator must verify those arrangements and provide any required notice and opt-out before enabling a practice that triggers those duties. Original identity files are kept through identity review and linked rentals, and longer only for a documented incident, claim, insurance requirement or legal hold; when those needs end, files should be securely deleted or de-identified. Reservation, agreement, payment, receipt and tax records are retained for applicable statutory, accounting, insurance and claims periods. CCPA/CPRA rights apply only where the business and consumer fall within that law's scope."],
                ["Controller and contact", "Frankey RentalsCars is the brand operating this website. The legal rental operator's name and California business address must appear in the rental agreement and privacy receipt. For access, correction or deletion requests, use the Contact form and include PRIVACY REQUEST in your message. Do not attach identity documents, passwords or sign-in codes."],
                ["Information we may process", "Name, email, phone number, access and profile details, language and theme preferences, support requests, reservations, pickup and return dates and locations, vehicle information, payment identifiers and statuses, and security records. When identity verification is enabled, the information required for that check may also be processed."],
                ["How information is used", "To create and secure accounts; verify email or phone details where applicable; manage reservations, payments, pickup and return; answer questions; prevent fraud, abuse and unauthorized access; maintain technical security; meet legal obligations; and respond to data-subject requests."],
                ["Sale, sharing and advertising", "This application workflow does not use identity-document images for advertising, and the frontend source reviewed contains no configured advertising-pixel integration. Google Maps Platform/Places receives location-search terms and selected Place IDs for pickup/return lookup. Whether any other provider disclosure constitutes a sale or sharing under the CCPA depends on actual vendor contracts and service settings; the operator must verify those arrangements and provide any required notice and opt-out before enabling a practice that triggers those duties. Marketing communications must respect applicable permissions and preferences; an optional choice to receive updates is separate and voluntary."],
                ["Service providers", "Firebase provides authentication; Google Maps Platform/Places supports location search and validation of selected pickup/return places; Cloudflare provides delivery and security; Render hosts the application and rental database; Square processes payments when enabled; Persona only if external identity verification is activated; and Brevo, Resend or Sender only when configured for transactional email. The email provider may process the recipient address and signed rental PDF, but this workflow does not send original identity-document files by email. Each provider receives only the information needed for its role and may operate systems outside California or the United States."],
                ["Payments and identity checks", "Payments are handled through the payment provider shown in the reservation flow. Frankey RentalsCars receives the identifiers and statuses needed to reconcile the transaction; do not share full card numbers or banking codes over the phone or WhatsApp. When identity verification is enabled, the provider and required information will be identified during the process."],
                ["Retention and internal access", "Account and contact details are kept while the account is active and for the time needed to close, protect or investigate its use. Original identity files are kept through verification and linked rentals, and longer only for a documented incident, claim, insurance requirement or legal hold; when those needs end, files should be securely deleted or de-identified. Reservation, agreement, payment, receipt and tax records are retained for applicable statutory, accounting, insurance and claims periods. Security logs and support records are kept while needed to investigate incidents, resolve requests and preserve relevant evidence. Access is limited to authorized personnel."],
                ["Security", "The service uses authentication, protected server sessions, request-integrity controls, input validation, restricted administrative access, audit records and traffic limits. We apply reasonable measures to reduce risk, but no Internet-connected service can guarantee absolute security."],
                ["Your rights and requests", "Where the CCPA/CPRA applies, you may have rights to access, correction, deletion, information about disclosures, opt-out of sale/sharing and limits on certain uses of sensitive information, subject to legal thresholds and exceptions. Submit a request through the Contact form and include “PRIVACY REQUEST” in your message. Do not include passwords or identity-document files in that form."],
                ["Transfers and external services", "Technology providers may process information in data centers outside your state or country. Where this happens, processing is governed by provider terms and safeguards required by applicable law. When you open WhatsApp, payment or verification services, the relevant provider's policies also apply."],
                ["Children", "The site is not designed for children to create accounts or enter rental agreements on their own. Do not submit children's information unless the relevant process and applicable law allow it."]
            ],
            closing: "This policy describes processing associated with the website and its features. The rental paperwork will identify the legal rental operator and any additional requirements that apply to the specific rental."
        },
        terms: {
            title: "Terms and Conditions",
            eyebrow: "SITE USE AND RENTAL TERMS",
            intro: "These terms explain the basic rules for using Frankey RentalsCars, creating an account and requesting a vehicle. The specific conditions for each rental appear in the reservation details and applicable rental agreement.",
            sections: [
                ["Website use", "Use the platform lawfully and provide accurate information. Do not interfere with the service, access another person's account, test third-party credentials, automate abusive requests or collect information through unauthorized means."],
                ["Account and security", "Each user must protect their credentials, keep their details up to date and report suspected unauthorized access. Frankey RentalsCars may request additional checks or temporarily limit operations when there are signs of fraud, risk or misuse."],
                ["Rental eligibility", "The driver must meet the legal and contractual requirements stated for the vehicle and rental jurisdiction, including any valid documents requested. Review the specific requirements before confirming a reservation."],
                ["Availability and reservations", "Viewing a vehicle or submitting a request does not by itself guarantee a confirmed reservation. Availability, dates, pickup location and return location are subject to validation and confirmation by the system or Frankey RentalsCars."],
                ["Pricing and payments", "Review the displayed price together with the rental period, currency, taxes, additional services and any applicable amounts before completing payment. Electronic payments are handled through the provider identified in the process. Do not share passwords, one-time codes or full card details with support staff."],
                ["Identity and fraud prevention", "Frankey RentalsCars may request identity verification or additional documents when needed to validate a reservation, meet obligations or reduce risk. Where an external provider is used, it will be identified during the process."],
                ["Pickup, use and return", "The vehicle must be used in accordance with the rental agreement, traffic rules and pickup and return instructions. Before accepting the rental, review the vehicle condition, dates, pickup and return location, fuel policy, mileage, coverage, deposit and any applicable charges."],
                ["Changes, cancellations and refunds", "Modification, cancellation, refund and possible charge rules depend on the applicable rate and rental agreement. Review them before confirming payment. Contact Frankey RentalsCars before proceeding if a condition is not displayed."],
                ["Suspension for abuse", "We may temporarily block sessions or requests that create abusive traffic, repeated access attempts, fraud, impersonation or risk to other people or the platform. Security measures do not replace review of a legitimate support issue."],
                ["Service availability and updates", "We work to keep the website available and current, but maintenance, external providers or incidents may cause interruptions. Changes to these terms will be posted here and will not retroactively change an accepted reservation except where required by law."]
            ],
            closing: "The specific rental paperwork controls vehicle-specific details, amounts and pickup and return obligations. Read those documents before paying or collecting the vehicle."
        },
        cookies: {
            title: "Cookie and Storage Policy",
            eyebrow: "SITE TECHNOLOGIES",
            intro: "Frankey RentalsCars uses browser storage and technical technologies needed to operate the website, remember preferences and protect sessions.",
            sections: [
                ["Session and security", "The platform uses protected session cookies to maintain access and validate requests. Do not delete session cookies while completing a reservation or authenticated operation."],
                ["Preferences", "Language, visual theme and some interface preferences may be saved in browser storage so your chosen settings are remembered."],
                ["Authentication", "Firebase Authentication may use its own cookies or storage to sign in, maintain sessions and complete the sign-in methods selected by the user."],
                ["Security and hosting", "Cloudflare and other infrastructure providers may use technical technologies to deliver content, detect abuse and keep the website available."],
                ["Browser controls", "You can clear cookies and storage in your browser settings. You may then need to sign in again or reselect preferences. Blocking necessary technologies may prevent some features from working."],
                ["Third-party technologies", "When you open WhatsApp, payment or identity-verification services, you use external services that may apply their own cookies and technologies. Review their policies before using them."]
            ],
            closing: "We do not describe advertising technologies as necessary when they are not part of the site's current functions. This policy will be updated if additional tools are introduced."
        }
    }
};

// Render each legal document as a readable, structured page with no placeholder operational claims.
export default function LegalPage({ type = "privacy" }) {
    const { language } = useApp();
    const data = content[language]?.[type] || content.es[type] || content.es.privacy;

    return (
        <PageShell>
            <section className="page-section">
                <div className="container legal-page">
                    <header className="legal-page__header">
                        <span className="page-hero__eyebrow">{data.eyebrow}</span>
                        <h1>{data.title}</h1>
                        <p className="legal-intro">{data.intro}</p>
                    </header>
                    <div className="legal-page__sections">
                        {data.sections.map(([heading, body], index) => (
                            <article className="legal-section" key={heading} id={type === "privacy" && index === 0 ? "privacy-notice-at-collection" : undefined}>
                                <span className="legal-section__number">{String(index + 1).padStart(2, "0")}</span>
                                <div><h2>{heading}</h2><p>{body}</p></div>
                            </article>
                        ))}
                    </div>
                    <div className="legal-note">{data.closing}</div>
                    {type === "privacy" && <p className="legal-intro">{language === "es" ? "Última actualización: 9 de diciembre de 2026. Esta política debe revisarse cuando cambien los datos, proveedores, finalidades o prácticas reales del negocio." : "Last updated: December 9, 2026. This policy must be reviewed when the business's actual data, providers, purposes or practices change."}</p>}
                    <p className="legal-back"><Link to="/">{language === "es" ? "Volver al inicio" : "Back to home"}</Link></p>
                </div>
            </section>
        </PageShell>
    );
}
