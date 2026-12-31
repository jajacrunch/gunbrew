// Embeds the card data of ../core/cards so the browser needs no files.
use std::{env, fs, path::Path};
fn main() {
    let sets = Path::new("../core/cards/sets");
    let mut names: Vec<String> = fs::read_dir(sets).unwrap().filter_map(|e| {
        let p = e.ok()?.path();
        let stem = p.file_stem()?.to_string_lossy().into_owned();
        (p.extension()? == "ron" && stem != "guests").then_some(stem)
    }).collect();
    names.sort();
    let mut out = String::from("pub const SET_FILES: &[(&str, &str)] = &[\n");
    for n in &names { out += &format!("    ({n:?}, include_str!(concat!(env!(\"CARGO_MANIFEST_DIR\"), \"/../core/cards/sets/{n}.ron\"))),\n"); }
    out += "];\n";
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("sets.rs"), out).unwrap();
    println!("cargo:rerun-if-changed=../core/cards");
}
