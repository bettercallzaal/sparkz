// Feedback goes to the public GitHub issues page (ORD-1537). Kept in a plain
// module, not in MobileNav: a server component that imports a value from a
// "use client" file gets a client reference, not the string.
export const FEEDBACK_URL = "https://github.com/bettercallzaal/sparkz/issues";
