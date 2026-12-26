// Which ways of signing in are switched on. GitHub always is; the others
// appear once their secrets are set on the Worker.
export function signInOptions() {
  return {
    google: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
    email: Boolean(process.env.RESEND_API_KEY),
  };
}

/** The one address people sign in at. Links in email are built from this,
 * never from the request, so a forged Host header cannot redirect them. */
export function consoleOrigin() {
  return process.env.CONSOLE_ORIGIN || "https://baseconsole.dev";
}
