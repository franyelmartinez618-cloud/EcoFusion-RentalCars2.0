import { useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import { apiClient } from "../../services/api";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import "../SimplePages.css";
import "./Contact.css";

function Contact() {
    const { language } = useApp();
    const { content } = useAppData();
    const [form, setForm] = useState({ name: "", email: "", phone: "", message: "", website: "" });
    const [formState, setFormState] = useState("idle");
    const [sending, setSending] = useState(false);
    const es = language === "es";
    const copy = es ? {
        eyebrow: "AYUDA Y CONTACTO",
        title: "Estamos para ayudarte",
        description: "Comunícate por teléfono o WhatsApp. Para consultas no urgentes, también puedes enviarnos un mensaje.",
        primary: "Línea principal",
        alternate: "Línea alternativa",
        call: "Llamar",
        whatsapp: "WhatsApp",
        form: "Envíanos una consulta",
        privacy: "Para ejercer derechos de privacidad o solicitar acceso, corrección o eliminación de datos, escribe SOLICITUD DE PRIVACIDAD en el mensaje e indica el correo de tu cuenta. No adjuntes licencias, identificaciones, contraseñas ni códigos.",
        contactPrivacy: "Las solicitudes de privacidad se atienden mediante este formulario. Incluye SOLICITUD DE PRIVACIDAD y un correo de respuesta; no adjuntes documentos oficiales.",
    } : {
        eyebrow: "HELP AND CONTACT",
        title: "We are here to help",
        description: "Reach us by phone or WhatsApp. For non-urgent questions, you can also send us a message.",
        primary: "Main line",
        alternate: "Alternate line",
        call: "Call",
        whatsapp: "WhatsApp",
        form: "Send us a question",
        privacy: "For privacy rights or requests to access, correct or delete information, include PRIVACY REQUEST in your message and identify the email on your account. Do not attach licenses, ID documents, passwords or sign-in codes.",
        contactPrivacy: "Privacy requests are handled through this form. Include PRIVACY REQUEST and a reply email; do not attach government identity documents.",
    };
    const savedCopy = content.copy?.[language] || {};
    const channels = [
        {
            number: "669-499-0584", tel: "+16694990584", wa: "16694990584",
            label: copy.primary,
            message: es ? "Hola, necesito ayuda con Frankey RentalsCars." : "Hello, I need help with Frankey RentalsCars.",
        },
        {
            number: "408-722-4634", tel: "+14087224634", wa: "14087224634",
            label: copy.alternate,
            message: es ? "Hola, estoy contactando a Frankey RentalsCars por la línea alternativa." : "Hello, I am contacting Frankey RentalsCars through the alternate line.",
        },
    ];

    return (
        <PageShell>
            <section className="contact-hero">
                <div className="container contact-hero__inner">
                    <span className="page-hero__eyebrow">{savedCopy.contactEyebrow || copy.eyebrow}</span>
                    <h1>{savedCopy.contactTitle || copy.title}</h1>
                    <p>{savedCopy.contactDescription || copy.description}</p>
                </div>
            </section>

            <section className="contact-channel-section">
                <div className="container">
                    <div className="contact-layout"><div className="contact-contact-column"><div className="contact-channel-grid">
                        {channels.map((channel) => (
                            <article className="contact-channel-card" key={channel.number}>
                                <div className="contact-channel-card__details">
                                    <span>{channel.label}</span>
                                    <strong>{channel.number}</strong>
                                </div>
                                <div className="contact-channel-card__actions">
                                    <a href={`tel:${channel.tel}`}>{copy.call}</a>
                                    <a href={`https://wa.me/${channel.wa}?text=${encodeURIComponent(channel.message)}`} target="_blank" rel="noopener noreferrer">{copy.whatsapp} ↗</a>
                                </div>
                            </article>
                        ))}
                    </div>
                    <p className="contact-channel-note">{savedCopy.contactPrivacy || copy.privacy}</p></div>

                    <form className="contact-inquiry-form" onSubmit={async (event) => {
                        event.preventDefault();
                        setSending(true);
                        setFormState("idle");
                        try {
                            await apiClient.submitContactInquiry(form);
                            setForm({ name: "", email: "", phone: "", message: "", website: "" });
                            setFormState("sent");
                        } catch (error) {
                            setFormState(error.status === 429 ? "limited" : "error");
                        } finally {
                            setSending(false);
                        }
                    }}>
                        <h2>{copy.form}</h2>
                        <p className="contact-inquiry-form__privacy-note">{copy.contactPrivacy}</p>
                        <label>{es ? "Nombre" : "Name"}<input required minLength={2} maxLength={160} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
                        <label>{es ? "Correo electrónico (obligatorio para responder)" : "Email (required for a reply)"}<input type="email" maxLength={254} required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                        <label>{es ? "Teléfono (opcional)" : "Phone (optional)"}<input type="tel" maxLength={40} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
                        <label>{es ? "Mensaje" : "Message"}<textarea required minLength={10} maxLength={2000} placeholder={es ? "Para solicitudes de privacidad, escribe SOLICITUD DE PRIVACIDAD al inicio." : "For privacy requests, start your message with PRIVACY REQUEST."} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} /></label>
                        <label className="contact-inquiry-form__website" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} /></label>
                        <button type="submit" disabled={sending}>{sending ? (es ? "Enviando…" : "Sending…") : (es ? "Enviar consulta" : "Send inquiry")}</button>
                        {formState !== "idle" && <p role="status">{formState === "sent" ? (es ? "Recibimos tu consulta. Te contactaremos pronto." : "Your inquiry was received. We will be in touch soon.") : formState === "limited" ? (es ? "Espera un momento antes de volver a intentarlo." : "Please wait before trying again.") : (es ? "No pudimos enviar la consulta. Inténtalo de nuevo." : "We could not send the inquiry. Please try again.")}</p>}
                    </form></div>
                </div>
            </section>
        </PageShell>
    );
}

export default Contact;
