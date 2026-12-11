use objc2_app_kit::{NSWindow, NSWindowButton};
use objc2_foundation::NSPoint;

// Keep the native title bar aligned with the macOS shell in src/app.css.
pub(super) const TITLEBAR_HEIGHT: f64 = 40.0;
pub(super) const TITLEBAR_LEFT_INSET: f64 = 78.0;

/// Called on the main thread after appearance, fullscreen, and size changes.
pub(super) fn center_traffic_lights(window: &tauri::WebviewWindow) -> Result<(), String> {
    let pointer = window.ns_window().map_err(|error| error.to_string())?;
    // SAFETY: Tauri owns this NSWindow and dispatches this function on its UI thread.
    unsafe {
        let window = &*pointer.cast::<NSWindow>();
        if let Some(frame_view) = window.contentView().and_then(|view| view.superview()) {
            frame_view.layoutSubtreeIfNeeded();
        }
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
        frame.size.height = TITLEBAR_HEIGHT;
        frame.origin.y = window.frame().size.height - frame.size.height;
        container.setFrame(frame);
        for (index, button) in [close, minimize, zoom].into_iter().enumerate() {
            // Match the reference's one-pixel offset below center at 2× scale.
            let y = (frame.size.height - button.frame().size.height) / 2.0 - 0.5;
            button.setFrameOrigin(NSPoint::new(13.0 + index as f64 * spacing, y));
        }
    }
    Ok(())
}
