//! Stiftvibration (z. B. Surface Slim Pen 2) über Windows.Devices.Input.PenDevice.
//! Windows braucht die Kennung des Stiftkontakts; die Weboberfläche kennt nur ihre eigene.
//! Deshalb: erst die übergebene, dann die zuletzt erfolgreiche, dann kleine Kennungen durchprobieren.

#[cfg(windows)]
mod imp {
    use std::sync::Mutex;
    use windows::Devices::Haptics::{KnownSimpleHapticsControllerWaveforms as W, SimpleHapticsController};
    use windows::Devices::Input::PenDevice;

    static LAST_ID: Mutex<u32> = Mutex::new(0);

    fn controller(hint: u32) -> Result<(u32, SimpleHapticsController), String> {
        let last = *LAST_ID.lock().unwrap();
        let mut err = String::from("Kein Stift mit Vibration gefunden");
        for id in [hint, last].into_iter().chain(1..=512) {
            if id == 0 {
                continue;
            }
            let Ok(pen) = PenDevice::GetFromPointerId(id) else { continue };
            match pen.SimpleHapticsController() {
                Ok(c) => {
                    *LAST_ID.lock().unwrap() = id;
                    return Ok((id, c));
                }
                Err(e) => err = format!("Stift gefunden, aber ohne Vibration ({})", e.message()),
            }
        }
        Err(err)
    }

    pub fn haptic(pointer_id: u32, kind: &str) -> Result<String, String> {
        let (id, c) = controller(pointer_id)?;
        let e = |e: windows::core::Error| e.message().to_string();
        if kind == "stop" {
            c.StopFeedback().map_err(e)?;
            return Ok(format!("Stift {id}: gestoppt"));
        }
        let want = match kind {
            "ink" => W::InkContinuous(),
            "pencil" => W::PencilContinuous(),
            _ => W::Click(),
        }
        .map_err(e)?;
        let list = c.SupportedFeedback().map_err(e)?;
        let mut pick = None;
        for i in 0..list.Size().map_err(e)? {
            let f = list.GetAt(i).map_err(e)?;
            let w = f.Waveform().map_err(e)?;
            if w == want {
                pick = Some(f);
                break;
            }
            if pick.is_none() && w == W::Click().map_err(e)? {
                pick = Some(f); // Ersatz, falls der Stift die gewünschte Welle nicht kann
            }
        }
        let f = pick.ok_or("Der Stift kennt keine passende Vibration")?;
        c.SendHapticFeedback(&f).map_err(e)?;
        Ok(format!("Stift {id}: Vibration gesendet"))
    }
}

#[tauri::command]
pub fn pen_haptic(pointer_id: u32, kind: String) -> Result<String, String> {
    #[cfg(windows)]
    {
        imp::haptic(pointer_id, &kind)
    }
    #[cfg(not(windows))]
    {
        let _ = (pointer_id, kind);
        Err("Stiftvibration gibt es nur unter Windows".into())
    }
}
