use std::{env, fs, path::PathBuf};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let icon_dir = manifest_dir.join("icons");
    fs::create_dir_all(&icon_dir).expect("create Tauri icon directory");

    // Valid 1x1 RGBA PNG. Replace with the branded product icon before release.
    let icon: [u8; 70] = [
        137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,
        8,6,0,0,0,31,21,196,137,0,0,0,13,73,68,65,84,120,156,99,112,104,
        56,240,31,0,5,4,2,128,60,158,3,128,0,0,0,0,73,69,78,68,174,66,96,130,
    ];
    fs::write(icon_dir.join("icon.png"), icon).expect("write bootstrap Tauri icon");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    tauri_build::build()
}
