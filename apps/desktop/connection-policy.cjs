"use strict";
// Only the operator's explicit origin receives Basic authentication.
// Unencrypted HTTP is permitted exclusively on numeric loopback addresses.
function connectionOrigin(value) {
  if (typeof value !== "string" || value.length > 2048) throw Error("INVALID_ADDRESS");
  let url;
  try { url = new URL(value.trim()); } catch { throw Error("INVALID_ADDRESS"); }
  if (url.username || url.password || url.search || url.hash || !["/", "/app"].includes(url.pathname))
    throw Error("INVALID_ADDRESS");
  const loopback = ["127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
    throw Error("HTTPS_REQUIRED");
  return url.origin;
}

function allowedRequest(value, origin) {
  try {
    const url = new URL(value);
    return url.origin === origin && !url.username && !url.password &&
      ["/app", "/preview-ui.js", "/favicon.ico", "/assets/brand/sahin-original.webp"].includes(url.pathname);
  } catch { return false; }
}

function allowedNavigation(value, origin) {
  return allowedRequest(value, origin) && new URL(value).pathname === "/app";
}

function credentials(value) {
  if (!value || typeof value.actor !== "string" || typeof value.token !== "string" ||
      !value.actor.trim() || value.actor.trim().length > 112 || /[\p{C}:]/u.test(value.actor) ||
      !/^(?:[0-9]{6}|[\x20-\x7e]{12,256})$/.test(value.token))
    throw Error("INVALID_CREDENTIALS");
  return { actor: value.actor.trim().normalize("NFC"), token: value.token };
}

module.exports = { connectionOrigin, allowedRequest, allowedNavigation, credentials };
