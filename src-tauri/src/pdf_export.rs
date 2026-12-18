use futures_channel::oneshot;
use std::{cell::RefCell, io::Read, path::Path, rc::Rc};
use tauri::{webview::PlatformWebview, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

#[cfg(not(target_os = "macos"))]
const MARGIN_MM: f64 = 14.0;
#[cfg(not(target_os = "macos"))]
const A4_WIDTH_MM: f64 = 210.0;
#[cfg(not(target_os = "macos"))]
const A4_HEIGHT_MM: f64 = 297.0;

type ExportResult = Result<(), String>;

#[derive(Clone)]
struct Completion(Rc<RefCell<Option<oneshot::Sender<ExportResult>>>>);

impl Completion {
    fn finish(&self, result: ExportResult) {
        if let Some(sender) = self.0.borrow_mut().take() {
            let _ = sender.send(result);
        }
    }
}

fn destination_name(name: &str) -> String {
    let stem = Path::new(name)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("document");
    let clean: String = stem
        .chars()
        .map(|ch| {
            if ch.is_control() || r#"<>:"/\|?*"#.contains(ch) {
                '_'
            } else {
                ch
            }
        })
        .take(100)
        .collect();
    let clean = clean.trim_matches([' ', '.']);
    format!("{}.pdf", if clean.is_empty() { "document" } else { clean })
}

#[tauri::command]
pub async fn export_pdf(
    window: WebviewWindow,
    name: String,
    capture_width: Option<f64>,
    capture_height: Option<f64>,
) -> Result<bool, String> {
    let file = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("PDF", &["pdf"])
        .set_file_name(destination_name(&name))
        .blocking_save_file();
    let Some(file) = file else {
        return Ok(false);
    };
    let destination = file.into_path().map_err(|error| error.to_string())?;
    if !destination
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
    {
        return Err("invalid_extension".into());
    }
    write_pdf(&window, &destination, capture_width.zip(capture_height)).await?;
    Ok(true)
}

pub(crate) async fn write_pdf(
    window: &WebviewWindow,
    destination: &Path,
    capture_size: Option<(f64, f64)>,
) -> ExportResult {
    let directory = destination.parent().ok_or("invalid_path")?;
    // Generate beside the destination, so a failed export cannot destroy an existing PDF.
    let staging = tempfile::Builder::new()
        .prefix(".shahsavar-pdf-")
        .tempdir_in(directory)
        .map_err(|error| error.to_string())?;
    let output = staging.path().join("document.pdf");
    let render_path = output.clone();
    let (sender, receiver) = oneshot::channel();
    window
        .with_webview(move |webview| {
            let complete = Completion(Rc::new(RefCell::new(Some(sender))));
            if let Err(error) = start_export(webview, &render_path, complete.clone(), capture_size) {
                complete.finish(Err(error));
            }
        })
        .map_err(|error| error.to_string())?;
    #[cfg(target_os = "macos")]
    let receiver = tokio::time::timeout(std::time::Duration::from_secs(60), receiver)
        .await
        .map_err(|_| "WebKit PDF export timed out")?;
    #[cfg(not(target_os = "macos"))]
    let receiver = receiver.await;
    receiver.map_err(|_| "PDF renderer closed")??;

    let mut signature = [0; 5];
    std::fs::File::open(&output)
        .and_then(|mut file| file.read_exact(&mut signature))
        .map_err(|error| error.to_string())?;
    if &signature != b"%PDF-" {
        return Err("invalid_pdf".into());
    }
    std::fs::rename(output, destination).map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn start_export(
    view: PlatformWebview,
    path: &Path,
    complete: Completion,
    _capture_size: Option<(f64, f64)>,
) -> ExportResult {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment6, ICoreWebView2_7,
    };
    use webview2_com::PrintToPdfCompletedHandler;
    use windows_core::{Interface, HSTRING, PCWSTR};

    let setup = || -> windows_core::Result<()> {
        // Tauri runs this closure on the thread that owns the WebView2 controller.
        unsafe {
            let webview = view
                .controller()
                .CoreWebView2()?
                .cast::<ICoreWebView2_7>()?;
            let settings = view
                .environment()
                .cast::<ICoreWebView2Environment6>()?
                .CreatePrintSettings()?;
            settings.SetPageWidth(A4_WIDTH_MM / 25.4)?;
            settings.SetPageHeight(A4_HEIGHT_MM / 25.4)?;
            settings.SetMarginTop(MARGIN_MM / 25.4)?;
            settings.SetMarginBottom(MARGIN_MM / 25.4)?;
            settings.SetMarginLeft(MARGIN_MM / 25.4)?;
            settings.SetMarginRight(MARGIN_MM / 25.4)?;
            settings.SetShouldPrintHeaderAndFooter(false)?;
            settings.SetShouldPrintBackgrounds(true)?;
            let path = HSTRING::from(path.as_os_str());
            let callback = PrintToPdfCompletedHandler::create(Box::new(move |status, success| {
                let result = status.map_err(|error| error.to_string()).and_then(|_| {
                    if success {
                        Ok(())
                    } else {
                        Err("WebView2 could not write the PDF".into())
                    }
                });
                complete.finish(result);
                Ok(())
            }));
            webview.PrintToPdf(PCWSTR(path.as_ptr()), &settings, &callback)
        }
    };
    setup().map_err(|error| error.to_string())
}

#[cfg(target_os = "linux")]
fn start_export(
    view: PlatformWebview,
    path: &Path,
    complete: Completion,
    _capture_size: Option<(f64, f64)>,
) -> ExportResult {
    use webkit2gtk::PrintOperationExt;

    let uri = tauri::Url::from_file_path(path).map_err(|_| "invalid_path")?;
    let settings = gtk::PrintSettings::new();
    // GTK's built-in file backend writes directly to disk. No CUPS printer is involved.
    settings.set_printer("Print to File");
    settings.set("output-file-format", Some("pdf"));
    settings.set("output-uri", Some(uri.as_str()));
    let size = gtk::PaperSize::new_custom("iso_a4", "A4", A4_WIDTH_MM, A4_HEIGHT_MM, gtk::Unit::Mm);
    settings.set_paper_size(&size);
    let page = gtk::PageSetup::new();
    page.set_paper_size(&size);
    page.set_top_margin(MARGIN_MM, gtk::Unit::Mm);
    page.set_bottom_margin(MARGIN_MM, gtk::Unit::Mm);
    page.set_left_margin(MARGIN_MM, gtk::Unit::Mm);
    page.set_right_margin(MARGIN_MM, gtk::Unit::Mm);

    let operation = webkit2gtk::PrintOperation::new(&view.inner());
    operation.set_print_settings(&settings);
    operation.set_page_setup(&page);
    let failure = Rc::new(RefCell::new(None));
    let operation_failure = failure.clone();
    operation
        .connect_failed(move |_, error| *operation_failure.borrow_mut() = Some(error.to_string()));
    // Keep ownership until WebKit emits finished, including after a failed signal.
    let running = RefCell::new(Some(operation.clone()));
    operation.connect_finished(move |_| {
        complete.finish(failure.borrow_mut().take().map_or(Ok(()), Err));
        running.borrow_mut().take();
    });
    operation.print();
    Ok(())
}

#[cfg(target_os = "macos")]
fn start_export(
    view: PlatformWebview,
    path: &Path,
    complete: Completion,
    capture_size: Option<(f64, f64)>,
) -> ExportResult {
    use block2::RcBlock;
    use objc2::MainThreadMarker;
    use objc2_foundation::{NSData, NSError, NSPoint, NSRect, NSSize};
    use objc2_web_kit::{WKPDFConfiguration, WKWebView};

    let (width, height) = capture_size
        .filter(|(width, height)| {
            width.is_finite() && height.is_finite() && *width > 0.0 && *height > 0.0
        })
        .ok_or("Invalid PDF capture size")?;
    let mtm = MainThreadMarker::new().ok_or("PDF export requires the AppKit main thread")?;
    let path = path.to_owned();

    // Tauri provides a live WKWebView on the main thread. WebKit copies the
    // completion block and returns asynchronously after capturing the document.
    unsafe {
        let webview = &*view.inner().cast::<WKWebView>();
        let configuration = WKPDFConfiguration::new(mtm);
        configuration.setRect(NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(width, height)));
        let callback = RcBlock::new(move |data: *mut NSData, error: *mut NSError| {
            let result = if let Some(data) = data.as_ref() {
                std::fs::write(&path, data.to_vec()).map_err(|error| error.to_string())
            } else if let Some(error) = error.as_ref() {
                Err(error.localizedDescription().to_string())
            } else {
                Err("WebKit returned no PDF".into())
            };
            complete.finish(result);
        });
        webview.createPDFWithConfiguration_completionHandler(Some(&configuration), &callback);
    }
    Ok(())
}
