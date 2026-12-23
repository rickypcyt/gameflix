fn main() {
    // Sin esto, un icono nuevo no entra en el ejecutable hasta una compilación limpia.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
