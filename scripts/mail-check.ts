import { checkBookingMail } from "@/modules/mail/booking-mail";

checkBookingMail().then(() => console.log("SMTP authenticated over TLS."), (error: unknown) => {
  const code = error instanceof Error && "code" in error && typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "CHECK_CONFIGURATION";
  console.error("SMTP check failed (" + code + ").");
  process.exitCode = 1;
});
