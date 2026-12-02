// All checkout sessions are created by FastAPI using the server-side Square credentials.
// Never use a public/static checkout URL or a client-side payment secret.
import { apiClient } from "./api";

export async function createCheckout({ reservationId } = {}) {
    const id = String(reservationId || "").trim();
    if (!id) {
        throw new Error("No se encontró la referencia de la reserva para iniciar el pago.");
    }
    const result = await apiClient.checkout(id);
    if (!result?.checkoutUrl) {
        throw new Error("El proveedor de pagos no devolvió una dirección de checkout válida.");
    }
    return result;
}
