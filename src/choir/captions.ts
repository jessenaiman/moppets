/** A sung line as it is shown: without its hold marks ("ma_ny", a lone "-"). */
export const shownWords = (text: string) => text.replace(/_/g, "").replace(/(^|\s)[~-](?=\s|$)/g, "").replace(/\s+/g, " ").trim();
