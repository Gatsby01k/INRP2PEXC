-- 0064 Face ID on the desk: an operator signs in, and confirms what matters, with a passkey (docs/adr/0044-desk-passkeys.md).
--
-- 1. `auth_passkey`: an operator's passkey — a key pair their device made (Face ID or Touch ID, Windows Hello, a phone or
--    a security key) whose private half never leaves it. The desk keeps the public half as a JWK, the credential's id, its
--    signature counter and a name the operator recognises. Only an active operator holds one (IX151).
-- 2. A desk session may be opened by a passkey (`auth_session.sign_in_method` and `sign_in.method` PASSKEY), and a passkey
--    confirms a step-up (`step_up_verification.method` PASSKEY). It is the device and the face or finger together, checked
--    by the device and proven by a signature over a single-use challenge — so it counts where the authenticator does.
--
-- Error code IX151 belongs to this migration. 0001–0063 are not edited.


-- 1. Passkeys ------------------------------------------------------------------------------------------------------------

CREATE TABLE auth_passkey (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
  -- The credential's id as the browser gives it (base64url). Unique across the desk: one credential, one operator.
  credential_id text NOT NULL UNIQUE CHECK (credential_id ~ '^[A-Za-z0-9_-]+$' AND length(credential_id) BETWEEN 2 AND 1366),
  -- The public half as a JWK: P-256 (ES256) or RSA (RS256). Never anything private: the device keeps that.
  public_key    jsonb NOT NULL CHECK (
    (public_key ->> 'kty' = 'EC' AND public_key ->> 'crv' = 'P-256' AND public_key ? 'x' AND public_key ? 'y' AND NOT public_key ? 'd')
    OR (public_key ->> 'kty' = 'RSA' AND public_key ? 'n' AND public_key ? 'e' AND NOT public_key ? 'd')),
  algorithm     integer NOT NULL CHECK (algorithm IN (-7, -257)),
  -- The authenticator's signature counter (an unsigned 32-bit number; 0 for passkeys that do not count).
  sign_count    bigint NOT NULL DEFAULT 0 CHECK (sign_count BETWEEN 0 AND 4294967295),
  transports    text[] NOT NULL DEFAULT '{}' CHECK (transports <@ ARRAY['ble', 'cable', 'hybrid', 'internal', 'nfc', 'smart-card', 'usb']::text[]),
  -- Synced by the device's own keychain (iCloud Keychain, Google Password Manager): it is on the operator's other devices too.
  backed_up     boolean NOT NULL DEFAULT false,
  name          text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  created_at    timestamptz NOT NULL DEFAULT statement_timestamp(),
  last_used_at  timestamptz
);
CREATE INDEX auth_passkey_user ON auth_passkey (user_id);

CREATE FUNCTION inrp2p_auth_passkey_operator() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  u record;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    SELECT kind, status INTO u FROM auth_user WHERE id = NEW.user_id;
    IF u.kind IS DISTINCT FROM 'OPERATOR' OR u.status IS DISTINCT FROM 'ACTIVE' THEN
      RAISE EXCEPTION 'only an active operator holds a passkey' USING ERRCODE = 'IX151';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.credential_id IS DISTINCT FROM OLD.credential_id OR NEW.public_key IS DISTINCT FROM OLD.public_key OR NEW.algorithm IS DISTINCT FROM OLD.algorithm) THEN
    RAISE EXCEPTION 'a passkey''s key is never changed: remove it and add the device again' USING ERRCODE = 'IX151';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER auth_passkey_operator BEFORE INSERT OR UPDATE ON auth_passkey
  FOR EACH ROW EXECUTE FUNCTION inrp2p_auth_passkey_operator();

GRANT SELECT, INSERT, UPDATE, DELETE ON auth_passkey TO inrp2p_app;


-- 2. A passkey opens a desk session and confirms -----------------------------------------------------------------------

ALTER TABLE auth_session DROP CONSTRAINT auth_session_sign_in_method_check;
ALTER TABLE auth_session ADD CONSTRAINT auth_session_sign_in_method_check CHECK (
  sign_in_method IS NULL
  OR (surface = 'CLIENT' AND sign_in_method IN ('EMAIL', 'TELEGRAM'))
  OR (surface = 'OPERATOR' AND sign_in_method IN ('PASSWORD', 'PASSKEY')));

ALTER TABLE sign_in DROP CONSTRAINT sign_in_method_check;
ALTER TABLE sign_in ADD CONSTRAINT sign_in_method_check CHECK (method IS NULL OR method IN ('EMAIL', 'TELEGRAM', 'PASSWORD', 'PASSKEY'));

ALTER TABLE step_up_verification DROP CONSTRAINT step_up_verification_method_check;
ALTER TABLE step_up_verification ADD CONSTRAINT step_up_verification_method_check CHECK (method IN ('TOTP', 'EMAIL', 'TELEGRAM', 'PASSKEY'));
