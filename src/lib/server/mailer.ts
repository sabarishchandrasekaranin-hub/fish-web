import "server-only";

export interface EmailMessage {
  to: string | string[];
  subject: string;
  text: string;
  category: "alert" | "status_update" | "weekly_summary" | "invite" | "help_reply";
}

export interface SentEmailReceipt {
  id: string;
  deliveredVia: "webhook" | "unavailable";
  sentAt: string;
}

export async function sendCampusMail(message: EmailMessage): Promise<SentEmailReceipt> {
  const recipients = Array.isArray(message.to) ? message.to : [message.to];
  const sentAt = new Date().toISOString();
  const id = `mail_${Date.now().toString(36)}`;
  const webhook = process.env.CAMPUS_MAIL_WEBHOOK_URL;

  if (webhook) {
    try {
      const response = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...message, to: recipients, sentAt }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return { id, deliveredVia: "webhook", sentAt };
    } catch {
      // Keep provider details and mail content out of application logs.
    }
  }

  return { id, deliveredVia: "unavailable", sentAt };
}
