// Use the business's calendar month consistently across servers and time zones.
const orderMonthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
});

export const orderMonth = (date = new Date()) => {
  const parts = Object.fromEntries(
    orderMonthFormatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}`;
};

export const orderSequence = (number, month) => {
  const prefix = `NRJ-${month}-`;
  if (typeof number !== "string" || !number.startsWith(prefix)) return 0;
  const suffix = number.slice(prefix.length);
  if (!/^\d+$/.test(suffix)) return 0;
  const sequence = Number(suffix);
  if (!Number.isSafeInteger(sequence))
    throw new Error("Existing order sequence exceeds the safe numeric range.");
  return sequence;
};

export const formatOrderNumber = (month, sequence) => {
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error("Invalid order sequence.");
  return `NRJ-${month}-${String(sequence).padStart(4, "0")}`;
};
