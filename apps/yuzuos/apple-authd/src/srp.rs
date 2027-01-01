// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! RFC 5054 2048-bit Apple Grand Slam Auth (GSA) SRP-6a cryptography, `spd` AES-256-CBC
//! decryption, `apptokens` HMAC-SHA256 checksum + AES-256-GCM decryption, and NIST P-224 ECIES
//! decryption for offline Find My (`acsnservice`) location reports.

use aes::Aes256;
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes128Gcm, Aes256Gcm, AesGcm, Nonce};
use anyhow::{Context, Result, anyhow, bail};
use cbc::cipher::{BlockDecryptMut, KeyIvInit, block_padding::Pkcs7};
use hmac::{Hmac, Mac};
use num_bigint::BigUint;
use p224::elliptic_curve::ecdh::diffie_hellman;
use p224::{PublicKey, SecretKey};
use pbkdf2::pbkdf2_hmac;
use rand::RngCore;
use sha2::{Digest, Sha256};
use typenum::U16;

type HmacSha256 = Hmac<Sha256>;
type Aes256Gcm16 = AesGcm<Aes256, U16>;

/// RFC 5054 2048-bit prime `N` (big-endian hex).
const SRP_N_HEX: &str = concat!(
    "AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050",
    "A37329CBB4A099ED8193E0757767A13DD52312AB4B03310DCD7F48A9DA04FD50",
    "E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B8",
    "55F97993EC975EEAA80D740ADBF4FF747359D041D5C33EA71D281E446B14773B",
    "CA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748",
    "544523B524B0D57D5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6",
    "AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB6",
    "94B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73"
);

pub const SRP_N_BYTES: usize = 256;

fn srp_n() -> BigUint {
    BigUint::from_bytes_be(&hex::decode(SRP_N_HEX).expect("valid RFC 5054 prime"))
}

fn srp_g() -> BigUint {
    BigUint::from(2u8)
}

fn pad_be(n: &BigUint, len: usize) -> Vec<u8> {
    let bytes = n.to_bytes_be();
    if bytes.len() >= len {
        return bytes[bytes.len() - len..].to_vec();
    }
    let mut out = vec![0u8; len];
    out[len - bytes.len()..].copy_from_slice(&bytes);
    out
}

pub struct SrpEphemeral {
    a: BigUint,
    pub a_pub: Vec<u8>,
}

pub fn generate_ephemeral() -> SrpEphemeral {
    let n = srp_n();
    let g = srp_g();
    let mut a_bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut a_bytes);
    let a = BigUint::from_bytes_be(&a_bytes);
    let a_pub = pad_be(&g.modpow(&a, &n), SRP_N_BYTES);
    SrpEphemeral { a, a_pub }
}

/// Derives Apple's password key for `s2k` or `s2k_fo` (hex-encoded SHA-256 before PBKDF2).
pub fn derive_gsa_password(password: &str, salt: &[u8], iterations: u32, protocol: &str) -> Result<[u8; 32]> {
    let digest = Sha256::digest(password.as_bytes());
    let material: Vec<u8> = match protocol {
        "s2k" => digest.to_vec(),
        "s2k_fo" => hex::encode(digest).into_bytes(),
        other => bail!("unsupported Apple SRP protocol: {other}"),
    };
    let mut out = [0u8; 32];
    pbkdf2_hmac::<Sha256>(&material, salt, iterations, &mut out);
    Ok(out)
}

pub struct SrpSessionProof {
    pub m1: Vec<u8>,
    pub expected_m2: Vec<u8>,
    pub session_key: Vec<u8>,
}

/// Computes Apple GSA SRP-6a proofs (`no_username_in_x` per RFC 5054 + Apple GSA convention).
pub fn compute_gsa_proofs(
    username: &str,
    derived_password: &[u8; 32],
    salt: &[u8],
    eph: &SrpEphemeral,
    b_pub_bytes: &[u8],
) -> Result<SrpSessionProof> {
    let n = srp_n();
    let g = srp_g();
    let b_pub = BigUint::from_bytes_be(b_pub_bytes);
    if &b_pub % &n == BigUint::ZERO {
        bail!("server SRP public key B is congruent to 0 mod N");
    }
    let n_bytes = pad_be(&n, SRP_N_BYTES);
    let g_bytes = pad_be(&g, SRP_N_BYTES);
    let b_bytes = pad_be(&b_pub, SRP_N_BYTES);

    let k = BigUint::from_bytes_be(&Sha256::digest([&n_bytes[..], &g_bytes[..]].concat()));
    let u = BigUint::from_bytes_be(&Sha256::digest([&eph.a_pub[..], &b_bytes[..]].concat()));

    // Apple GSA uses `x = H(salt || H(":" || derived_password))` (no username inside inner hash).
    let mut inner = Sha256::new();
    inner.update(b":");
    inner.update(derived_password);
    let inner_hash = inner.finalize();

    let mut x_hash = Sha256::new();
    x_hash.update(salt);
    x_hash.update(inner_hash);
    let x = BigUint::from_bytes_be(&x_hash.finalize());

    let v = g.modpow(&x, &n);
    let kv = (&k * &v) % &n;
    let base = if b_pub >= kv {
        (&b_pub - &kv) % &n
    } else {
        (&n + &b_pub - &kv) % &n
    };
    let exp = &eph.a + &u * &x;
    let s = base.modpow(&exp, &n);
    let s_bytes = pad_be(&s, SRP_N_BYTES);
    let session_key = Sha256::digest(&s_bytes).to_vec();

    let h_n = Sha256::digest(&n_bytes);
    let h_g = Sha256::digest(&g_bytes);
    let xor_ng: Vec<u8> = h_n.iter().zip(h_g.iter()).map(|(a, b)| a ^ b).collect();
    let h_i = Sha256::digest(username.as_bytes());

    let mut m1_hasher = Sha256::new();
    m1_hasher.update(&xor_ng);
    m1_hasher.update(h_i);
    m1_hasher.update(salt);
    m1_hasher.update(&eph.a_pub);
    m1_hasher.update(&b_bytes);
    m1_hasher.update(&session_key);
    let m1 = m1_hasher.finalize().to_vec();

    let mut m2_hasher = Sha256::new();
    m2_hasher.update(&eph.a_pub);
    m2_hasher.update(&m1);
    m2_hasher.update(&session_key);
    let expected_m2 = m2_hasher.finalize().to_vec();

    Ok(SrpSessionProof {
        m1,
        expected_m2,
        session_key,
    })
}

/// Decrypts GSA `spd` blob with AES-256-CBC using HMAC-SHA256 derived key and IV.
pub fn decrypt_spd_aes_cbc(session_key: &[u8], ciphertext: &[u8]) -> Result<Vec<u8>> {
    let key = hmac_sha256(session_key, b"extra data key:")?;
    let iv_full = hmac_sha256(session_key, b"extra data iv:")?;
    let decryptor = cbc::Decryptor::<Aes256>::new_from_slices(&key, &iv_full[..16])
        .map_err(|_| anyhow!("initializing AES-256-CBC decryptor"))?;
    let plaintext = decryptor
        .decrypt_padded_vec_mut::<Pkcs7>(ciphertext)
        .map_err(|_| anyhow!("decrypting GSA spd payload failed"))?;
    Ok(plaintext)
}

/// Computes GSA `apptokens` request checksum: `HMAC-SHA256(sk, "apptokens" || adsid || app)`.
pub fn apptokens_checksum(sk: &[u8], adsid: &str, apps: &[&str]) -> Result<Vec<u8>> {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(sk).map_err(|_| anyhow!("invalid sk"))?;
    mac.update(b"apptokens");
    mac.update(adsid.as_bytes());
    for app in apps {
        mac.update(app.as_bytes());
    }
    Ok(mac.finalize().into_bytes().to_vec())
}

/// Decrypts GSA `apptokens` encrypted token plist (`et`) using AES-256-GCM with `sk`.
/// Supports Apple's standard `version(3) || iv(16) || ciphertext || tag(16)` with AAD = `version`,
/// plus a 12-byte IV fallback.
pub fn decrypt_apptokens_et(sk: &[u8], et: &[u8]) -> Result<Vec<u8>> {
    if et.len() > 3 + 16 + 16 {
        let aad = &et[..3];
        let iv16 = &et[3..19];
        let msg = &et[19..];
        if let Ok(cipher) = Aes256Gcm16::new_from_slice(sk) {
            if let Ok(plain) = cipher.decrypt(iv16.into(), Payload { msg, aad }) {
                return Ok(plain);
            }
        }
    }
    if et.len() > 3 + 12 + 16 {
        let aad = &et[..3];
        let iv12 = Nonce::from_slice(&et[3..15]);
        let msg = &et[15..];
        if let Ok(cipher) = Aes256Gcm::new_from_slice(sk) {
            if let Ok(plain) = cipher.decrypt(iv12, Payload { msg, aad }) {
                return Ok(plain);
            }
        }
    }
    bail!("decrypting GSA apptokens `et` payload failed")
}

/// Decrypted offline Find My (`acsnservice`) report.
#[derive(Clone, Debug)]
pub struct DecryptedOfflineReport {
    pub timestamp_ms: i64,
    pub lat: f64,
    pub lon: f64,
    pub accuracy_m: f64,
}

/// Decrypts an Apple offline Find My (`acsnservice`) report payload with a 28-byte NIST P-224 private key.
pub fn decrypt_acsn_report(private_key_28: &[u8], payload: &[u8]) -> Result<DecryptedOfflineReport> {
    if payload.len() < 88 {
        bail!("acsnservice payload too short ({} bytes)", payload.len());
    }
    let ts_apple = u32::from_be_bytes([payload[0], payload[1], payload[2], payload[3]]) as i64;
    // Apple epoch offset: 2001-01-01T00:00:00Z = 978307200s (11323 days * 86400).
    let timestamp_ms = (ts_apple + 978_307_200) * 1000;

    let mut enc = &payload[4..];
    if enc.len() == 85 {
        enc = &enc[1..];
    }
    if enc.len() < 84 {
        bail!("unexpected encrypted acsnservice slice length {}", enc.len());
    }
    let eph_pub_bytes = &enc[1..58]; // 57-byte uncompressed NIST P-224 point
    let ciphertext = &enc[58..68]; // 10 bytes: lat(4) + lon(4) + acc(1) + status(1)
    let tag = &enc[68..84]; // 16-byte GCM tag

    let secret = SecretKey::from_slice(private_key_28).context("invalid P-224 private key")?;
    let eph_pub = PublicKey::from_sec1_bytes(eph_pub_bytes).context("invalid P-224 ephemeral key")?;
    let shared = diffie_hellman(secret.to_nonzero_scalar(), eph_pub.as_affine());

    let mut kdf = Sha256::new();
    kdf.update(shared.raw_secret_bytes());
    kdf.update([0u8, 0, 0, 1]);
    kdf.update(eph_pub_bytes);
    let sym = kdf.finalize();

    let cipher = Aes128Gcm::new_from_slice(&sym[..16]).map_err(|_| anyhow!("AES-128-GCM key"))?;
    let mut ct_and_tag = Vec::with_capacity(ciphertext.len() + tag.len());
    ct_and_tag.extend_from_slice(ciphertext);
    ct_and_tag.extend_from_slice(tag);
    // Apple uses a 16-byte IV (`sym[16..32]`); compute AES-128-GCM with 16-byte nonce!
    let cipher16 =
        AesGcm::<aes::Aes128, U16>::new_from_slice(&sym[..16]).map_err(|_| anyhow!("AES-128-GCM16"))?;
    let plain = cipher16
        .decrypt((&sym[16..32]).into(), ct_and_tag.as_slice())
        .or_else(|_| cipher.decrypt(Nonce::from_slice(&sym[16..28]), ct_and_tag.as_slice()))
        .map_err(|_| anyhow!("decrypting acsnservice AES-GCM report failed"))?;

    if plain.len() < 9 {
        bail!("decrypted acsnservice payload too short");
    }
    let lat = i32::from_be_bytes([plain[0], plain[1], plain[2], plain[3]]) as f64 / 10_000_000.0;
    let lon = i32::from_be_bytes([plain[4], plain[5], plain[6], plain[7]]) as f64 / 10_000_000.0;
    let accuracy_m = plain[8] as f64;

    Ok(DecryptedOfflineReport {
        timestamp_ms,
        lat,
        lon,
        accuracy_m,
    })
}

/// Computes the base64-encoded SHA-256 of the 28-byte x-coordinate of a P-224 private key's public key
/// (the `id` queried in `gateway.icloud.com/acsnservice/fetch`).
pub fn hashed_adv_key_b64(private_key_28: &[u8]) -> Result<String> {
    use base64::Engine;
    use p224::elliptic_curve::sec1::ToEncodedPoint;
    let secret = SecretKey::from_slice(private_key_28).context("invalid P-224 private key")?;
    let encoded = secret.public_key().to_encoded_point(false);
    let x = encoded.x().ok_or_else(|| anyhow!("missing P-224 x coordinate"))?;
    let hash = Sha256::digest(x);
    Ok(base64::engine::general_purpose::STANDARD.encode(hash))
}

fn hmac_sha256(key: &[u8], msg: &[u8]) -> Result<[u8; 32]> {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(key).map_err(|_| anyhow!("invalid HMAC key"))?;
    mac.update(msg);
    let mut out = [0u8; 32];
    out.copy_from_slice(&mac.finalize().into_bytes());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use aes_gcm::aead::Aead;

    #[test]
    fn apptokens_et_roundtrip_16byte_iv() {
        let sk = [0x42u8; 32];
        let version = b"GSA";
        let iv = [0x11u8; 16];
        let plain = b"<?xml version=\"1.0\"?><plist><dict/></plist>";
        let cipher = Aes256Gcm16::new_from_slice(&sk).unwrap();
        let ct = cipher
            .encrypt((&iv).into(), Payload { msg: plain.as_slice(), aad: version })
            .unwrap();
        let mut et = Vec::new();
        et.extend_from_slice(version);
        et.extend_from_slice(&iv);
        et.extend_from_slice(&ct);
        let decoded = decrypt_apptokens_et(&sk, &et).unwrap();
        assert_eq!(decoded, plain);
    }

    #[test]
    fn apptokens_checksum_is_deterministic() {
        let sk = [7u8; 32];
        let a = apptokens_checksum(&sk, "12345", &["com.apple.gs.icloud.auth"]).unwrap();
        let b = apptokens_checksum(&sk, "12345", &["com.apple.gs.icloud.auth"]).unwrap();
        assert_eq!(a.len(), 32);
        assert_eq!(a, b);
    }
}
