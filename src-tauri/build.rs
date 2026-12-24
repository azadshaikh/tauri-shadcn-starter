fn main() {
    println!("cargo:rerun-if-changed=../app.config.json");
    let out = std::process::Command::new(std::env::var("RUSTC").unwrap())
        .arg("--version")
        .output()
        .unwrap();
    println!(
        "cargo:rustc-env=RUST_VERSION={}",
        String::from_utf8_lossy(&out.stdout)
            .split_whitespace()
            .nth(1)
            .unwrap()
    );
    tauri_build::build()
}
