// Compile on demand only for expired sessions. Missing locks or older rustc
// versions fail closed. Never wait for Cargo or delete an active working tree.
use std::{
    env,
    fs::{self, File},
    io,
    path::{Path, PathBuf},
};
fn lock(path: &Path) -> io::Result<File> {
    if !path.symlink_metadata()?.is_file() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let f = File::options().read(true).write(true).open(path)?;
    f.try_lock().map_err(io::Error::other)?;
    Ok(f)
}
fn main() -> io::Result<()> {
    let path = PathBuf::from(env::args_os().nth(1).unwrap());
    let group = path.parent().unwrap();
    let profile = group.parent().unwrap().parent().unwrap();
    assert!(
        profile == Path::new("src-tauri/target/debug")
            || profile == Path::new("src-tauri/target/release")
    );
    assert_eq!(group.parent().unwrap(), profile.join("incremental"));
    let _cargo = lock(&profile.join(".cargo-lock"))?;
    let _build = lock(&profile.join(".cargo-build-lock"))?;
    let _artifacts = lock(&profile.join(".cargo-artifact-lock"))?;
    let name = path.file_name().unwrap().to_str().unwrap();
    let marker = group.join(format!("{}.lock", &name[..20]));
    let session = lock(&marker)?;
    assert_eq!(
        path.canonicalize()?,
        env::current_dir()?.canonicalize()?.join(&path)
    );
    assert!(path.join("dep-graph.bin").symlink_metadata()?.is_file());
    for entry in fs::read_dir(&path)? {
        let entry = entry?;
        assert!(entry.file_type()?.is_file());
        assert!(matches!(
            entry.path().extension().and_then(|x| x.to_str()),
            Some("bin" | "bc" | "o")
        ));
    }
    fs::remove_dir_all(path)?;
    drop(session);
    fs::remove_file(marker)
}
