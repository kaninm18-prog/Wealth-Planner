// Face ID / Touch ID with a passkey (WebAuthn) and its PRF secret. No DOM and no storage: js/lock.js keeps the
// encrypted PIN (lockBioSeal / lockBioOpen) and js/lockscreen.js has the screens. The same file is in both apps.
//
// The passkey lives in the device's keychain (iCloud Keychain on an iPhone or iPad). Its PRF secret is only handed
// out after Face ID succeeds, and only to this site, so the PIN it encrypts is as safe as the PIN itself.
// PRF needs iOS / iPadOS 18.4 or newer; where it is missing, bioSecret fails with 'noprf' and only the PIN works.
// Loaded as a plain <script> after js/lock.js (uses lockRandom).
var BIO_TIMEOUT = 60000;

// Is there a built-in authenticator (Face ID, Touch ID, Windows Hello…) on this device?
function bioSupported() {
  if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials ||
      !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return Promise.resolve(false);
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function(){ return false; });
}
// The PRF secret in a WebAuthn answer, or null when the device gave none.
function bioPrf(c) {
  var x = c && c.getClientExtensionResults ? c.getClientExtensionResults() : null;
  var f = x && x.prf && x.prf.results && x.prf.results.first;
  return f ? new Uint8Array(f) : null;
}
// Make a passkey for this app on this device (Face ID asks once). Resolves { cred, secret }: the passkey's id, and
// its PRF secret for `salt` if the device already gave it here (otherwise null: ask with bioSecret).
function bioRegister(appName, salt) {
  return navigator.credentials.create({ publicKey: {
    rp: { name: appName },
    user: { id: lockRandom(16), name: appName, displayName: appName },
    challenge: lockRandom(32),                     // nothing is verified on a server: the PRF secret is what matters
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
    timeout: BIO_TIMEOUT,
    extensions: { prf: { eval: { first: salt } } }
  } }).then(function(c) { return { cred: new Uint8Array(c.rawId), secret: bioPrf(c) }; });
}
// Face ID with the passkey `cred` → its PRF secret for `salt` (32 bytes). Rejects if cancelled or failed, or with
// Error('noprf') if the device answered without a PRF secret.
function bioSecret(cred, salt) {
  return navigator.credentials.get({ publicKey: {
    challenge: lockRandom(32),
    allowCredentials: [{ type: 'public-key', id: cred }],
    userVerification: 'required',
    timeout: BIO_TIMEOUT,
    extensions: { prf: { eval: { first: salt } } }
  } }).then(function(a) {
    var s = bioPrf(a);
    if (!s) throw new Error('noprf');
    return s;
  });
}
