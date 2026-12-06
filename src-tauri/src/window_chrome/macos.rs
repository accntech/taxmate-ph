use objc2_app_kit::{NSWindow, NSWindowButton};
use objc2_foundation::NSPoint;

/// Called on the main thread after layout and after fullscreen/resize changes.
pub(super) fn center_traffic_lights(window: &tauri::WebviewWindow) -> Result<(), String> {
    let pointer = window.ns_window().map_err(|error| error.to_string())?;
    // SAFETY: Tauri owns this NSWindow and dispatches this function on its UI thread.
    unsafe {
        let window = &*pointer.cast::<NSWindow>();
        let close = window.standardWindowButton(NSWindowButton::CloseButton)
            .ok_or("Close button is unavailable")?;
        let minimize = window.standardWindowButton(NSWindowButton::MiniaturizeButton)
            .ok_or("Minimize button is unavailable")?;
        let zoom = window.standardWindowButton(NSWindowButton::ZoomButton)
            .ok_or("Zoom button is unavailable")?;
        let container = close.superview().and_then(|view| view.superview())
            .ok_or("Traffic-light container is unavailable")?;
        let spacing = minimize.frame().origin.x - close.frame().origin.x;
        let mut frame = container.frame();
        frame.size.height = 35.0;
        frame.origin.y = window.frame().size.height - frame.size.height;
        container.setFrame(frame);
        for (index, button) in [close, minimize, zoom].into_iter().enumerate() {
            let y = (frame.size.height - button.frame().size.height) / 2.0;
            button.setFrameOrigin(NSPoint::new(16.0 + index as f64 * spacing, y));
        }
    }
    Ok(())
}
