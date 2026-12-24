const MAILER_SECRET_PROPERTY = "FRANKEY_MAILER_SECRET";
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

function createFrankeyMailerSecret() {
  const secret = [
    Utilities.getUuid().replace(/-/g, ""),
    Utilities.getUuid().replace(/-/g, ""),
    Utilities.getUuid().replace(/-/g, "")
  ].join("");
  PropertiesService.getScriptProperties().setProperty(MAILER_SECRET_PROPERTY, secret);
  console.log("Copy this value to Render as GOOGLE_APPS_SCRIPT_MAILER_SECRET. Do not share it or commit it.");
  console.log(secret);
  return secret;
}

function doGet() {
  const configured = Boolean(PropertiesService.getScriptProperties().getProperty(MAILER_SECRET_PROPERTY));
  return jsonOutput({ ok: true, service: "Frankey private Gmail mailer", configured: configured });
}

function doPost(event) {
  try {
    const raw = event && event.postData && event.postData.contents ? event.postData.contents : "";
    if (!raw || raw.length > 18 * 1024 * 1024) {
      return jsonOutput({ ok: false, code: "INVALID_REQUEST" });
    }

    const request = JSON.parse(raw);
    const expectedSecret = PropertiesService.getScriptProperties().getProperty(MAILER_SECRET_PROPERTY) || "";
    const suppliedSecret = String(request.secret || "");
    if (!expectedSecret || !constantTimeEquals(expectedSecret, suppliedSecret)) {
      return jsonOutput({ ok: false, code: "UNAUTHORIZED" });
    }

    const to = String(request.to || "").trim();
    const subject = String(request.subject || "").trim().slice(0, 180);
    const textBody = String(request.text || "").slice(0, 10000);
    const htmlBody = String(request.html || "").slice(0, 200000);
    const fromName = String(request.fromName || "Frankey RentalsCars").trim().slice(0, 80);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || (!textBody && !htmlBody)) {
      return jsonOutput({ ok: false, code: "INVALID_MESSAGE" });
    }

    const attachments = [];
    const suppliedAttachments = Array.isArray(request.attachments) ? request.attachments.slice(0, 2) : [];
    suppliedAttachments.forEach(function(item) {
      const filename = String(item.filename || "document.pdf").replace(/[\\/\\\\]/g, "_").slice(0, 120);
      const content = String(item.content || "");
      if (!content || content.length > 12 * 1024 * 1024) {
        throw new Error("ATTACHMENT_TOO_LARGE");
      }
      const bytes = Utilities.base64Decode(content);
      if (bytes.length > MAX_ATTACHMENT_BYTES) {
        throw new Error("ATTACHMENT_TOO_LARGE");
      }
      attachments.push(Utilities.newBlob(bytes, "application/pdf", filename));
    });

    MailApp.sendEmail(to, subject, textBody || "Este mensaje contiene contenido HTML.", {
      htmlBody: htmlBody || undefined,
      name: fromName || "Frankey RentalsCars",
      attachments: attachments
    });

    return jsonOutput({ ok: true, accepted: true });
  } catch (error) {
    console.error("Frankey mailer request failed: " + String(error && error.message || "UNKNOWN").slice(0, 120));
    return jsonOutput({ ok: false, code: "SEND_FAILED" });
  }
}

function constantTimeEquals(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function jsonOutput(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
