#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod dpapi;

use serde::Serialize;
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[derive(Default)]
struct Desktop(Arc<Mutex<Runtime>>);

#[derive(Default)]
struct Runtime {
    child: Option<Child>,
    url: Option<Url>,
    error: Option<String>,
    allowed_origin: Option<String>,
    saved_server: Option<String>,
}

#[derive(Serialize)]
struct Status {
    terminal: bool,
    ready: bool,
    error: Option<String>,
    server: Option<String>,
}

fn bundled(url: &Url) -> bool {
    url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri"
}

fn ensure_bootstrap(window: &WebviewWindow) -> Result<(), String> {
    if bundled(&window.url().map_err(|err| err.to_string())?) {
        Ok(())
    } else {
        Err("Desktop setup is only available from the bundled launcher.".into())
    }
}

#[tauri::command]
fn desktop_status(window: WebviewWindow, desktop: State<'_, Desktop>) -> Result<Status, String> {
    ensure_bootstrap(&window)?;
    let state = desktop.0.lock().map_err(|err| err.to_string())?;
    Ok(Status {
        terminal: cfg!(target_arch = "x86"),
        ready: state.url.is_some(),
        error: state.error.clone(),
        server: state.saved_server.clone(),
    })
}

#[tauri::command]
fn open_standalone(window: WebviewWindow, desktop: State<'_, Desktop>) -> Result<(), String> {
    ensure_bootstrap(&window)?;
    let url = desktop.0.lock().map_err(|err| err.to_string())?.url.clone()
        .ok_or("The local stack is still starting.")?;
    window.navigate(url).map_err(|err| err.to_string())
}

#[tauri::command]
async fn connect_terminal(
    window: WebviewWindow,
    desktop: State<'_, Desktop>,
    address: String,
) -> Result<(), String> {
    ensure_bootstrap(&window)?;
    if !cfg!(target_arch = "x86") {
        return Err("Install the Terminal build to connect to a remote host.".into());
    }
    let url = Url::parse(address.trim()).map_err(|_| "Enter a complete HTTPS server address.")?;
    if url.scheme() != "https" || url.host_str().is_none() || !url.username().is_empty()
        || url.password().is_some() || url.path() != "/" || url.query().is_some() || url.fragment().is_some()
    {
        return Err("Enter the HTTPS origin of a trusted Manav server.".into());
    }
    let health = url.join("/manav-health").map_err(|err| err.to_string())?;
    let verified = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let response = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(8))
            .redirect(reqwest::redirect::Policy::none())
            .build().map_err(|err| err.to_string())?
            .get(health).send().map_err(|_| "Could not reach the Manav server over trusted HTTPS.")?;
        if !response.status().is_success() || response.headers().get("x-manav-service")
            .and_then(|value| value.to_str().ok()) != Some("1")
        {
            return Err("The address did not return the Manav health marker.".into());
        }
        Ok(())
    }).await.map_err(|err| err.to_string())?;
    verified?;
    let data = data_directory().map_err(|err| err.to_string())?;
    fs::create_dir_all(&data).map_err(|err| err.to_string())?;
    fs::write(data.join("terminal-url.txt"), url.as_str()).map_err(|err| err.to_string())?;
    desktop.0.lock().map_err(|err| err.to_string())?.allowed_origin =
        Some(url.origin().ascii_serialization());
    window.navigate(url).map_err(|err| err.to_string())
}

fn data_directory() -> std::io::Result<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(|base| PathBuf::from(base).join("Manav"))
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::NotFound, "LOCALAPPDATA is unavailable"))
}

fn start_runtime(resources: PathBuf, data: PathBuf, desktop: Arc<Mutex<Runtime>>) -> std::io::Result<()> {
    let runtime = resources.join("runtime");
    let mut child = Command::new(runtime.join("node").join("node.exe"))
        .arg(runtime.join("supervisor.mjs"))
        .arg(&data)
        .env("MANAV_SHELL_EXE", std::env::current_exe()?)
        .current_dir(&runtime)
        .creation_flags(0x0800_0000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let stdout = child.stdout.take().expect("supervisor stdout is piped");
    desktop.lock().unwrap().child = Some(child);
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) {
                let mut state = desktop.lock().unwrap();
                if let Some(url) = value["url"].as_str().and_then(|value| Url::parse(value).ok()) {
                    if url.scheme() == "http" && url.host_str() == Some("127.0.0.1") {
                        state.allowed_origin = Some(url.origin().ascii_serialization());
                        state.url = Some(url);
                        state.error = None;
                    }
                } else if let Some(error) = value["error"].as_str() {
                    state.error = Some(error.to_owned());
                }
            }
        }
        let mut state = desktop.lock().unwrap();
        state.url = None;
        if state.error.is_none() {
            state.error = Some("The local stack exited. Check the Manav logs and reopen the app.".into());
        }
    });
    Ok(())
}

fn stop_runtime(desktop: &Desktop) {
    let Ok(mut state) = desktop.0.lock() else { return };
    let Some(mut child) = state.child.take() else { return };
    drop(state);
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(b"stop\n");
    }
    let deadline = Instant::now() + Duration::from_secs(40);
    while Instant::now() < deadline {
        if matches!(child.try_wait(), Ok(Some(_))) {
            return;
        }
        thread::sleep(Duration::from_millis(100));
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn main() {
    let args: Vec<_> = std::env::args().collect();
    if args.len() == 3 && args[1] == "--dpapi" {
        let result = match args[2].as_str() {
            "Protect" => dpapi::pipe(true),
            "Unprotect" => dpapi::pipe(false),
            _ => Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "invalid DPAPI mode")),
        };
        if result.is_err() { std::process::exit(1); }
        return;
    }
    let application = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .manage(Desktop::default())
        .invoke_handler(tauri::generate_handler![desktop_status, open_standalone, connect_terminal])
        .setup(|app| {
            let data = data_directory()?;
            let desktop = app.state::<Desktop>().0.clone();
            if cfg!(target_arch = "x86") {
                desktop.lock().unwrap().saved_server = fs::read_to_string(data.join("terminal-url.txt")).ok();
            } else {
                let resources = app.path().resource_dir()?;
                if let Err(error) = start_runtime(resources, data, desktop.clone()) {
                    desktop.lock().unwrap().error = Some(format!("Could not start the installed runtime: {error}"));
                }
            }
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Manav")
                .inner_size(1100.0, 710.0)
                .min_inner_size(800.0, 420.0)
                .on_navigation(move |url| {
                    bundled(url) || desktop.lock().unwrap().allowed_origin.as_deref()
                        == Some(url.origin().ascii_serialization().as_str())
                })
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("could not initialize Manav");
    application.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            stop_runtime(&app.state::<Desktop>());
        }
    });
}
