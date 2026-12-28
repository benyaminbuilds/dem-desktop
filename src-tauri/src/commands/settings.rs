use std::collections::BTreeMap;
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use tauri_plugin_autostart::ManagerExt;

use crate::db::{Db, settings};
use crate::error::AppError;
use crate::tray::{self, Tray};

const LAUNCH_AT_STARTUP: &str = "app.launch_at_startup";

fn set_launch_at_startup(app: &AppHandle, enabled: bool) -> Result<(), AppError> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|error| {
        eprintln!("[dem] launch at startup: {error}");
        AppError::Invalid("Could not change launch at startup".to_string())
    })
}

/// Makes the operating system match the saved preference. A failure is logged and ignored so DEM still opens.
pub fn sync_launch_at_startup(app: &AppHandle, db: &Db) {
    let wanted = db
        .with(|conn| Ok(settings::get_bool(conn, LAUNCH_AT_STARTUP, true)))
        .unwrap_or(true);
    match app.autolaunch().is_enabled() {
        Ok(current) if current == wanted => {}
        Ok(_) => {
            if let Err(error) = set_launch_at_startup(app, wanted) {
                eprintln!("[dem] {error}");
            }
        }
        Err(error) => eprintln!("[dem] launch at startup: {error}"),
    }
}

#[derive(Serialize, Clone)]
struct Changed {
    key: String,
    value: String,
}

#[tauri::command]
pub async fn setting_all(db: State<'_, Arc<Db>>) -> Result<BTreeMap<String, String>, AppError> {
    db.with(|c| settings::all(c))
}

/// Saves one setting, then tells every window so the small windows follow (theme, timer lengths).
#[tauri::command]
pub async fn setting_set(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    key: String,
    value: String,
) -> Result<String, AppError> {
    let previous = if key == LAUNCH_AT_STARTUP {
        Some(db.with(|c| Ok(settings::get_bool(c, LAUNCH_AT_STARTUP, true)))?)
    } else {
        None
    };
    let stored = db.with(|c| settings::set(c, &key, &value))?;
    if key == LAUNCH_AT_STARTUP
        && let Err(error) = set_launch_at_startup(&app, stored == "true")
    {
        if let Some(previous) = previous {
            let _ = db.with(|c| {
                settings::set(
                    c,
                    LAUNCH_AT_STARTUP,
                    if previous { "true" } else { "false" },
                )
            });
        }
        return Err(error);
    }
    let _ = app.emit(
        "setting-changed",
        Changed {
            key,
            value: stored.clone(),
        },
    );
    Ok(stored)
}

#[tauri::command]
pub fn set_native_labels(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    tray: State<'_, Tray>,
    labels: settings::NativeLabels,
) -> Result<(), AppError> {
    db.with(|conn| settings::save_native_labels(conn, &labels))?;
    tray::set_native_labels(&app, &tray, labels)
}
