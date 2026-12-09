import "server-only";

export type OtpEmailPurpose = "signin" | "signup" | "reset_password";

export function isBrevoConfigured(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() && process.env.BREVO_SENDER_EMAIL?.trim()
  );
}

function getEmailCopy(purpose: OtpEmailPurpose) {
  switch (purpose) {
    case "signup":
      return {
        subject: "Verify your Aether AI account",
        heading: "Verify your email address",
        intro:
          "Use the 6-digit verification code below to finish creating your Aether AI account.",
      };
    case "reset_password":
      return {
        subject: "Reset your Aether AI password",
        heading: "Password reset verification code",
        intro:
          "Use the 6-digit code below to verify your identity and set a new password for Aether AI.",
      };
    case "signin":
    default:
      return {
        subject: "Your Aether AI sign-in code",
        heading: "Sign in to Aether AI",
        intro:
          "Enter the 6-digit one-time passcode below to sign in securely without a password.",
      };
  }
}

export async function sendBrevoOtpEmail(params: {
  toEmail: string;
  toName?: string;
  code: string;
  purpose: OtpEmailPurpose;
}): Promise<{ messageId?: string }> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || "Aether AI";

  if (!apiKey || !senderEmail) {
    throw new Error(
      "Brevo Email OTP is not configured. Add BREVO_API_KEY and BREVO_SENDER_EMAIL to .env.local."
    );
  }

  const copy = getEmailCopy(params.purpose);
  const spacedCode = params.code.split("").join(" ");

  const htmlContent = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#F4F7FB;font-family:Inter,system-ui,-apple-system,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:20px;border:1px solid #E2E8F0;overflow:hidden;">
    <tr>
      <td style="padding:28px 28px 18px;background:linear-gradient(135deg,#4F46E5,#06B6D4);color:#FFFFFF;">
        <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">Aether AI</div>
        <div style="font-size:13px;opacity:0.9;margin-top:4px;">${copy.heading}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#475569;">${copy.intro}</p>
        <div style="margin:20px 0;padding:18px;border-radius:14px;background:#F4F7FB;border:1px solid #CBD5E1;text-align:center;">
          <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#4F46E5;">${params.code}</div>
        </div>
        <p style="margin:0;font-size:12px;line-height:1.6;color:#64748B;">
          This code expires in <strong>10 minutes</strong>. You can request a new code after 30 seconds. If you did not request this email, you can safely ignore it.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textContent = `${copy.heading}

${copy.intro}

Your code: ${spacedCode}

This code expires in 10 minutes.`;

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: params.toEmail, ...(params.toName ? { name: params.toName } : {}) }],
      subject: `${copy.subject} (${params.code})`,
      htmlContent,
      textContent,
    }),
  });

  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = rawText.slice(0, 240);
    try {
      const parsed = JSON.parse(rawText);
      errMsg = parsed?.message || errMsg;
    } catch {
      // Keep snippet
    }
    throw new Error(`Brevo API error (${res.status}): ${errMsg}`);
  }

  try {
    const data = JSON.parse(rawText) as { messageId?: string };
    return { messageId: data.messageId };
  } catch {
    return {};
  }
}
