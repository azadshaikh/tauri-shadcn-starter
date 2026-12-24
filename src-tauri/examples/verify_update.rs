//! Offline verification using the same Minisign format as the Tauri updater.
use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use std::{env, fs, path::Path};

fn decode(text: &str) -> Result<String, Box<dyn std::error::Error>> {
    Ok(String::from_utf8(STANDARD.decode(text.trim())?)?)
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let config: serde_json::Value = serde_json::from_str(include_str!("../../app.config.json"))?;
    let key = PublicKey::decode(&decode(
        config["updatePublicKey"]
            .as_str()
            .ok_or("Missing public key")?,
    )?)?;
    let mut count = 0;
    for arg in env::args().skip(1) {
        let path = Path::new(&arg);
        let sig = Signature::decode(&decode(&fs::read_to_string(format!("{arg}.sig"))?)?)?;
        key.verify(&fs::read(path)?, &sig, true)?;
        count += 1;
    }
    if count == 0 {
        return Err("Missing updater payloads".into());
    }
    Ok(())
}
