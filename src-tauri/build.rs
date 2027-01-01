use std::{env, fs, path::PathBuf};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let icon_dir = manifest_dir.join("icons");
    fs::create_dir_all(&icon_dir).expect("create Tauri icon directory");

    // A valid 1x1 PNG keeps source checkouts buildable before the branded icon is added.
    // Replace this bootstrap asset with the final product icon before release packaging.
    let icon = [
        137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
        0, 0, 0, 1, 0, 0, 0, 1, 8, 4, 0, 0, 0, 181, 28, 12, 2,
        0, 0, 0, 11, 73, 68, 65, 84, 120, 218, 99, 252, 255, 31, 0,
        3, 3, 2, 0, 239, 191, 165, 119, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ];
    fs::write(icon_dir.join("icon.png"), icon).expect("write bootstrap Tauri icon");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    tauri_build::build()
}
