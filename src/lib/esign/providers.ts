/**
 * Booking e-sign providers (DocuSign + Dropbox Sign).
 * Platform-level API keys for v1 — enterprise "bring your own" later.
 */

export type EsignProvider = "dropbox_sign" | "docusign";

export type EsignSendInput = {
  /** Absolute or fetchable URL to the PDF. */
  fileUrl: string;
  fileName: string;
  title: string;
  signerEmail: string;
  signerName: string;
  /** Echoed in metadata / custom fields for webhook matching. */
  clientRequestId: string;
  /** Optional message to the signer. */
  message?: string;
};

export type EsignSendResult = {
  providerRequestId: string;
  status: "sent";
};

export function dropboxSignConfigured(): boolean {
  return Boolean(process.env.DROPBOX_SIGN_API_KEY?.trim());
}

export function docusignConfigured(): boolean {
  return Boolean(
    process.env.DOCUSIGN_INTEGRATION_KEY?.trim() &&
      process.env.DOCUSIGN_USER_ID?.trim() &&
      process.env.DOCUSIGN_ACCOUNT_ID?.trim() &&
      process.env.DOCUSIGN_PRIVATE_KEY?.trim(),
  );
}

export function providerReady(provider: EsignProvider): boolean {
  return provider === "dropbox_sign" ? dropboxSignConfigured() : docusignConfigured();
}

/**
 * Send a document for signature via Dropbox Sign (HelloSign).
 * https://developers.hellosign.com/api/reference/operation/signatureRequestSend/
 */
export async function sendViaDropboxSign(
  input: EsignSendInput,
): Promise<EsignSendResult> {
  const apiKey = process.env.DROPBOX_SIGN_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Dropbox Sign is not configured. Set DROPBOX_SIGN_API_KEY in the server env.",
    );
  }

  const testMode =
    process.env.DROPBOX_SIGN_TEST_MODE === "true" ||
    process.env.NODE_ENV !== "production";

  const form = new FormData();
  form.append("title", input.title);
  form.append("subject", input.title);
  if (input.message) form.append("message", input.message);
  form.append("signers[0][email_address]", input.signerEmail);
  form.append("signers[0][name]", input.signerName);
  form.append("file_urls[0]", input.fileUrl);
  form.append("metadata[shield_request_id]", input.clientRequestId);
  form.append("test_mode", testMode ? "1" : "0");

  const auth = Buffer.from(`${apiKey}:`).toString("base64");
  const res = await fetch("https://api.hellosign.com/v3/signature_request/send", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}` },
    body: form,
  });

  const body = (await res.json().catch(() => ({}))) as {
    error?: { error_msg?: string };
    signature_request?: { signature_request_id?: string };
  };

  if (!res.ok || !body.signature_request?.signature_request_id) {
    throw new Error(
      body.error?.error_msg || `Dropbox Sign send failed (${res.status})`,
    );
  }

  return {
    providerRequestId: body.signature_request.signature_request_id,
    status: "sent",
  };
}

/**
 * DocuSign JWT send (simplified). Requires DOCUSIGN_* env + consent once.
 * Uses REST v2.1 envelopes API with a remote document URL download first.
 */
export async function sendViaDocuSign(
  input: EsignSendInput,
): Promise<EsignSendResult> {
  if (!docusignConfigured()) {
    throw new Error(
      "DocuSign is not configured. Set DOCUSIGN_INTEGRATION_KEY, DOCUSIGN_USER_ID, DOCUSIGN_ACCOUNT_ID, and DOCUSIGN_PRIVATE_KEY.",
    );
  }

  // Lazy require so builds without the SDK still compile; we use fetch + JWT manually.
  const accessToken = await getDocuSignAccessToken();
  const accountId = process.env.DOCUSIGN_ACCOUNT_ID!.trim();
  const base =
    process.env.DOCUSIGN_BASE_PATH?.trim() ||
    "https://demo.docusign.net/restapi";

  const fileRes = await fetch(input.fileUrl);
  if (!fileRes.ok) {
    throw new Error("Could not download paperwork PDF for DocuSign.");
  }
  const buf = Buffer.from(await fileRes.arrayBuffer());
  const documentBase64 = buf.toString("base64");

  const envelope = {
    emailSubject: input.title,
    status: "sent",
    documents: [
      {
        documentBase64,
        name: input.fileName || "document.pdf",
        fileExtension: "pdf",
        documentId: "1",
      },
    ],
    recipients: {
      signers: [
        {
          email: input.signerEmail,
          name: input.signerName,
          recipientId: "1",
          routingOrder: "1",
          tabs: {
            signHereTabs: [
              {
                documentId: "1",
                pageNumber: "1",
                xPosition: "100",
                yPosition: "700",
              },
            ],
          },
        },
      ],
    },
    customFields: {
      textCustomFields: [
        {
          name: "shield_request_id",
          value: input.clientRequestId,
          show: "false",
        },
      ],
    },
  };

  const res = await fetch(`${base}/v2.1/accounts/${accountId}/envelopes`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(envelope),
  });

  const body = (await res.json().catch(() => ({}))) as {
    envelopeId?: string;
    message?: string;
    errorCode?: string;
  };

  if (!res.ok || !body.envelopeId) {
    throw new Error(
      body.message || body.errorCode || `DocuSign send failed (${res.status})`,
    );
  }

  return { providerRequestId: body.envelopeId, status: "sent" };
}

export async function sendEsign(
  provider: EsignProvider,
  input: EsignSendInput,
): Promise<EsignSendResult> {
  if (provider === "dropbox_sign") return sendViaDropboxSign(input);
  return sendViaDocuSign(input);
}

/** Minimal JWT grant for DocuSign (RS256). Private key may be PEMwith \\n escapes. */
async function getDocuSignAccessToken(): Promise<string> {
  const integrationKey = process.env.DOCUSIGN_INTEGRATION_KEY!.trim();
  const userId = process.env.DOCUSIGN_USER_ID!.trim();
  const privateKeyRaw = process.env.DOCUSIGN_PRIVATE_KEY!.trim();
  const privateKey = privateKeyRaw.replace(/\\n/g, "\n");
  const authBase =
    process.env.DOCUSIGN_OAUTH_BASE?.trim() || "https://account-d.docusign.com";

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: integrationKey,
    sub: userId,
    aud: authBase.replace("https://", ""),
    iat: now,
    exp: now + 3600,
    scope: "signature impersonation",
  };

  const { createSign } = await import("crypto");
  const enc = (obj: object) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const data = `${enc(header)}.${enc(payload)}`;
  const sign = createSign("RSA-SHA256");
  sign.update(data);
  const signature = sign.sign(privateKey, "base64url");
  const assertion = `${data}.${signature}`;

  const res = await fetch(`${authBase}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !body.access_token) {
    throw new Error(
      body.error_description ||
        body.error ||
        "DocuSign JWT auth failed. Grant consent to the integration key first.",
    );
  }
  return body.access_token;
}
