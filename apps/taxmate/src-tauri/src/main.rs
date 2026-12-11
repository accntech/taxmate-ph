// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(desktop)]
    if taxmate_ph_lib::run_stdio_if_requested() {
        return;
    }
    taxmate_ph_lib::run()
}
