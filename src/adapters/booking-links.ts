export interface BookingLinks {
  calcom: string;
  calendly: string;
}

export function bookingLinks(env: NodeJS.ProcessEnv): BookingLinks {
  return {
    calcom: env.CALCOM_BOOKING_URL?.trim() ?? "",
    calendly: env.CALENDLY_BOOKING_URL?.trim() ?? "",
  };
}

export function bookingFallbackLine(links: BookingLinks): string {
  if (links.calcom) return `Or pick a time: ${links.calcom}`;
  if (links.calendly) return `Or pick a time: ${links.calendly}`;
  return "";
}
