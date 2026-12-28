import axios from "axios";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const ENV_KEYS = [
  "MAIL_PROVIDER",
  "EMAIL_PROVIDER",
  "BREVO_API_KEY",
  "BREVO_API_URL",
  "MAIL_FROM_EMAIL",
  "MAIL_FROM_NAME",
  "SENDGRID_API_KEY",
  "IDOXXY_APP_URL",
] as const;

const clearEmailEnv = () => {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
};

describe("EmailService Brevo provider", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    clearEmailEnv();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearEmailEnv();
  });

  it("prefers MAIL_PROVIDER=brevo over legacy EMAIL_PROVIDER=sendgrid and escapes HTML", async () => {
    process.env.MAIL_PROVIDER = "brevo";
    process.env.EMAIL_PROVIDER = "sendgrid";
    process.env.SENDGRID_API_KEY = "legacy-sendgrid-placeholder";
    process.env.BREVO_API_KEY = "test-brevo-credential";
    process.env.MAIL_FROM_EMAIL = "no-reply@idoxxy.com";
    process.env.MAIL_FROM_NAME = "iDoxxy";
    process.env.IDOXXY_APP_URL = "https://staging.idoxxy.com/";

    const postSpy = vi.spyOn(axios, "post").mockResolvedValue({
      data: { messageId: "<20261228.abc@smtp-relay.mailin.fr>" },
    } as any);

    const { emailService } = await import("../src/services/emailService");
    const result = await emailService.sendDocumentsEmail({
      to: "client@example.com",
      customerName: `<script>alert("x")</script>`,
      shopName: `Sklep & Co`,
      documents: [
        {
          name: `Regulamin <b>1</b>`,
          uniqueLink: "doc/123?a=1",
          validTo: undefined,
        },
      ],
    });

    expect(result).toEqual({
      ok: true,
      messageId: "<20261228.abc@smtp-relay.mailin.fr>",
    });
    expect(postSpy).toHaveBeenCalledTimes(1);

    const [url, body, config] = postSpy.mock.calls[0]!;
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(config?.headers?.["api-key"]).toBe("test-brevo-credential");
    expect(config?.headers?.["Content-Type"]).toBe("application/json");
    expect(config?.timeout).toBe(15000);

    const payload = body as Record<string, any>;
    expect(payload.sender).toEqual({ email: "no-reply@idoxxy.com", name: "iDoxxy" });
    expect(payload.to).toEqual([{ email: "client@example.com" }]);
    expect(payload.htmlContent).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(payload.htmlContent).toContain("Sklep &amp; Co");
    expect(payload.htmlContent).toContain("Regulamin &lt;b&gt;1&lt;/b&gt;");
    expect(payload.htmlContent).toContain("https://staging.idoxxy.com/access/doc%2F123%3Fa%3D1");
    expect(payload.textContent).toContain("https://staging.idoxxy.com/access/doc%2F123%3Fa%3D1");
  });

  it("returns ok=false and does not call Brevo API when BREVO_API_KEY is missing", async () => {
    process.env.EMAIL_PROVIDER = "brevo";
    const postSpy = vi.spyOn(axios, "post");

    const { emailService } = await import("../src/services/emailService");
    const result = await emailService.sendEmail({
      to: "client@example.com",
      subject: "Test",
      text: "Hello",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("BREVO_API_KEY");
    expect(postSpy).not.toHaveBeenCalled();
  });

  it("returns ok=false when Brevo HTTP call fails", async () => {
    process.env.MAIL_PROVIDER = "brevo";
    process.env.BREVO_API_KEY = "test-brevo-credential";

    vi.spyOn(axios, "post").mockRejectedValue(new Error("Request failed with status code 401"));

    const { emailService } = await import("../src/services/emailService");
    const result = await emailService.sendEmail({
      to: "client@example.com",
      subject: "Test",
      text: "Hello",
    });

    expect(result).toEqual({
      ok: false,
      error: "Request failed with status code 401",
    });
  });
});
