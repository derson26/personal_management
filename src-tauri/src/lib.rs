use std::path::PathBuf;
use tauri::Manager;

fn caminho_dados(app: &tauri::AppHandle, nome: &str) -> Result<PathBuf, String> {
  let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
  Ok(dir.join(nome))
}

#[tauri::command]
fn ler_ficheiro(app: tauri::AppHandle, nome: String) -> Result<Option<Vec<u8>>, String> {
  let caminho = caminho_dados(&app, &nome)?;
  match std::fs::read(&caminho) {
    Ok(bytes) => Ok(Some(bytes)),
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
    Err(e) => Err(e.to_string()),
  }
}

#[tauri::command]
fn gravar_ficheiro(app: tauri::AppHandle, nome: String, bytes: Vec<u8>) -> Result<(), String> {
  let caminho = caminho_dados(&app, &nome)?;
  if let Some(parent) = caminho.parent() {
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
  }
  std::fs::write(&caminho, bytes).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![ler_ficheiro, gravar_ficheiro])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
