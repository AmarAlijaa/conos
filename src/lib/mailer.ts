/**
 * Mail transport placeholder. No email provider has been chosen yet (open decision).
 * Development: the message is printed to the server console so the flow can be tested.
 * Production: nothing is sent and the link is NOT logged (it is a credential). Plug a provider in here.
 */
export async function sendMail(msg: { to: string; subject: string; text: string }): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    console.warn(`[mail] No mail provider configured; not sending "${msg.subject}".`);
    return;
  }
  console.info(`\n[mail:dev] To: ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`);
}
