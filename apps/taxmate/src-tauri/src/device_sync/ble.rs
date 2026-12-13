use std::{
    io::{self, Read, Write},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};

const DISCONNECTED: &str = "The Bluetooth device disconnected or stopped responding.";
const UNSUPPORTED: &str =
    "This Bluetooth pairing needs a desktop to show the QR code and Android to scan it.";
const CHARACTERISTIC: uuid::Uuid = uuid::Uuid::from_u128(0xf843aecb_f610_4e27_ad81_71ae884799f1);

#[derive(Clone, Default)]
pub(super) struct Cancellation(Arc<AtomicBool>);

impl Cancellation {
    pub fn cancel(&self) {
        self.0.store(true, Ordering::Release);
    }

    pub fn active(&self) -> bool {
        !self.0.load(Ordering::Acquire)
    }
}

fn disconnected() -> io::Error {
    io::Error::other(DISCONNECTED)
}

pub(super) fn attach_desktop(
    service: [u8; 16],
    cancel: Cancellation,
) -> Result<Box<dyn super::protocol::Stream>, String> {
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    {
        desktop::connect(uuid::Uuid::from_bytes(service), cancel)
            .map(|stream| Box::new(stream) as Box<dyn super::protocol::Stream>)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        let _ = (service, cancel);
        Err(UNSUPPORTED.into())
    }
}

pub(super) fn attach_android(
    service: [u8; 16],
    cancel: Cancellation,
    prompt: bool,
) -> Result<Box<dyn super::protocol::Stream>, String> {
    #[cfg(target_os = "android")]
    {
        android::connect(uuid::Uuid::from_bytes(service), cancel, prompt)
            .map(|stream| Box::new(stream) as Box<dyn super::protocol::Stream>)
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (service, cancel, prompt);
        Err(UNSUPPORTED.into())
    }
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
mod desktop {
    use super::*;
    use btleplug::{
        api::{Central, Characteristic, Manager as _, Peripheral as _, ScanFilter, WriteType},
        platform::{Manager, Peripheral, PeripheralId},
    };
    use std::{
        collections::{BTreeSet, VecDeque},
        sync::Mutex,
        time::{Duration, Instant},
    };
    use tokio::{
        runtime::Runtime,
        time::{sleep, timeout},
    };

    const RADIO: &str = "Turn on Bluetooth and allow this app to find nearby devices.";

    // Disconnect operates on the physical peripheral, not one GATT service.
    // Reserve it through stream teardown so a duplicate invitation cannot
    // disconnect an established link before the Noise handshake checks its key.
    static IN_USE: Mutex<BTreeSet<PeripheralId>> = Mutex::new(BTreeSet::new());
    struct Reservation(PeripheralId);

    impl Reservation {
        fn acquire(id: PeripheralId) -> Result<Self, &'static str> {
            if !IN_USE.lock().map_err(|_| RADIO)?.insert(id.clone()) {
                return Err("This Bluetooth device is already connected.");
            }
            Ok(Self(id))
        }
    }

    impl Drop for Reservation {
        fn drop(&mut self) {
            IN_USE
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&self.0);
        }
    }

    pub(super) struct BluetoothStream {
        runtime: Runtime,
        peripheral: Peripheral,
        _reservation: Reservation,
        characteristic: Characteristic,
        write_size: usize,
        pending: VecDeque<u8>,
        cancel: Cancellation,
    }

    pub(super) fn connect(
        service: uuid::Uuid,
        cancel: Cancellation,
    ) -> Result<BluetoothStream, String> {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|_| RADIO)?;
        let (peripheral, characteristic, write_size, reservation) = runtime.block_on(async {
            let manager = timeout(Duration::from_secs(3), Manager::new())
                .await
                .ok()
                .and_then(Result::ok)
                .ok_or(RADIO)?;
            let adapters = manager.adapters().await.map_err(|_| RADIO)?;
            let adapter = adapters.into_iter().next().ok_or(RADIO)?;
            adapter
                .start_scan(ScanFilter {
                    services: vec![service],
                })
                .await
                .map_err(|_| RADIO)?;
            let deadline = Instant::now() + Duration::from_secs(120);
            let found = async {
                while cancel.active() && Instant::now() < deadline {
                    for peripheral in adapter.peripherals().await.map_err(|_| RADIO)? {
                        if let Some(properties) =
                            peripheral.properties().await.map_err(|_| RADIO)?
                        {
                            if properties.services.contains(&service) {
                                return Ok(peripheral);
                            }
                        }
                    }
                    sleep(Duration::from_millis(200)).await;
                }
                Err("The Bluetooth invitation expired.")
            }
            .await;
            let _ = adapter.stop_scan().await;
            let peripheral = found?;
            let reservation = Reservation::acquire(peripheral.id())?;
            let selection: Result<_, &str> = async {
                peripheral
                    .connect_with_timeout(Duration::from_secs(4))
                    .await
                    .map_err(|_| DISCONNECTED)?;
                peripheral
                    .discover_services_with_timeout(Duration::from_secs(4))
                    .await
                    .map_err(|_| DISCONNECTED)?;
                let characteristic = peripheral
                    .characteristics()
                    .into_iter()
                    .find(|characteristic| {
                        characteristic.service_uuid == service
                            && characteristic.uuid == CHARACTERISTIC
                    })
                    .ok_or(DISCONNECTED)?;
                let hello = timeout(Duration::from_secs(4), peripheral.read(&characteristic))
                    .await
                    .map_err(|_| DISCONNECTED)?
                    .map_err(|_| DISCONNECTED)?;
                let [2, size @ 20..=244] = hello.as_slice() else {
                    return Err(DISCONNECTED);
                };
                Ok((peripheral.clone(), characteristic, usize::from(*size)))
            }
            .await;
            if selection.is_err() {
                let _ = timeout(Duration::from_secs(2), peripheral.disconnect()).await;
            }
            selection
                .map(|(device, characteristic, size)| (device, characteristic, size, reservation))
        })?;
        Ok(BluetoothStream {
            runtime,
            peripheral,
            _reservation: reservation,
            characteristic,
            write_size,
            pending: VecDeque::new(),
            cancel,
        })
    }

    impl Read for BluetoothStream {
        fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
            if buffer.is_empty() {
                return Ok(0);
            }
            if self.pending.is_empty() {
                let peripheral = &self.peripheral;
                let characteristic = &self.characteristic;
                let cancel = &self.cancel;
                let chunk = self.runtime.block_on(async {
                    timeout(Duration::from_secs(8), async {
                        while cancel.active() {
                            let data = peripheral
                                .read(characteristic)
                                .await
                                .map_err(|_| disconnected())?;
                            match data.split_first() {
                                Some((&1, bytes)) if !bytes.is_empty() && bytes.len() <= 244 => {
                                    return Ok(bytes.to_vec())
                                }
                                Some((&0, [])) => sleep(Duration::from_millis(20)).await,
                                _ => return Err(disconnected()),
                            }
                        }
                        Err(disconnected())
                    })
                    .await
                    .map_err(|_| disconnected())?
                })?;
                self.pending.extend(chunk);
            }
            let count = buffer.len().min(self.pending.len());
            for (slot, byte) in buffer.iter_mut().zip(self.pending.drain(..count)) {
                *slot = byte;
            }
            Ok(count)
        }
    }

    impl Write for BluetoothStream {
        fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
            if !self.cancel.active() {
                return Err(disconnected());
            }
            if buffer.is_empty() {
                return Ok(0);
            }
            let count = buffer.len().min(self.write_size);
            self.runtime
                .block_on(async {
                    timeout(
                        Duration::from_secs(4),
                        self.peripheral.write(
                            &self.characteristic,
                            &buffer[..count],
                            WriteType::WithResponse,
                        ),
                    )
                    .await
                })
                .map_err(|_| disconnected())?
                .map_err(|_| disconnected())?;
            Ok(count)
        }

        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    impl Drop for BluetoothStream {
        fn drop(&mut self) {
            let _ = self.runtime.block_on(async {
                timeout(Duration::from_secs(2), self.peripheral.disconnect()).await
            });
        }
    }
}

#[cfg(target_os = "android")]
mod android {
    use super::*;
    use jni::{
        objects::{JByteArray, JClass, JObject, JString, JValue},
        JNIEnv, JavaVM,
    };
    use std::{
        thread,
        time::{Duration, Instant},
    };

    const ERROR: &str = "Could not use Bluetooth. Turn it on and check nearby-device permissions.";

    fn adapter<T>(
        call: impl FnOnce(&mut JNIEnv<'_>, JClass<'_>, &JObject<'_>) -> jni::errors::Result<T>,
    ) -> Result<T, String> {
        let android = ndk_context::android_context();
        // Tao retains the JVM and this global application-context reference.
        let vm = unsafe { JavaVM::from_raw(android.vm().cast()) }.map_err(|_| ERROR)?;
        let mut env = vm.attach_current_thread().map_err(|_| ERROR)?;
        let result = env.with_local_frame(16, |env| {
            let raw: jni::sys::jobject = android.context().cast();
            let context = unsafe { &*std::ptr::from_ref(&raw).cast::<JObject>() };
            let loader = env
                .call_method(context, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?
                .l()?;
            let name = env.new_string("ph.taxmate.desktop.TaxMateBluetooth")?;
            let class = env
                .call_method(
                    loader,
                    "loadClass",
                    "(Ljava/lang/String;)Ljava/lang/Class;",
                    &[JValue::Object(&name)],
                )?
                .l()?;
            call(env, JClass::from(class), context)
        });
        result.map_err(|_| {
            let _ = env.exception_clear();
            ERROR.into()
        })
    }

    pub(super) struct BluetoothStream {
        token: String,
        cancel: Cancellation,
    }

    pub(super) fn connect(
        service: uuid::Uuid,
        cancel: Cancellation,
        prompt: bool,
    ) -> Result<BluetoothStream, String> {
        let token = service.to_string();
        let error = adapter(|env, class, context| {
            let token = env.new_string(&token)?;
            let characteristic = env.new_string(CHARACTERISTIC.to_string())?;
            let result = env.call_static_method(
                class, "start", "(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;Z)Ljava/lang/String;",
                &[JValue::Object(context), JValue::Object(&token), JValue::Object(&characteristic), JValue::Bool(prompt.into())],
            )?.l()?;
            if result.is_null() {
                return Ok(None);
            }
            let result = JString::from(result);
            let message = env.get_string(&result)?.into();
            Ok(Some(message))
        })?;
        if let Some(error) = error {
            return Err(error);
        }
        let stream = BluetoothStream { token, cancel };
        let deadline = Instant::now() + Duration::from_secs(22);
        while stream.cancel.active() && Instant::now() < deadline {
            let status = adapter(|env, class, _| {
                let token = env.new_string(&stream.token)?;
                env.call_static_method(
                    class,
                    "connected",
                    "(Ljava/lang/String;)I",
                    &[JValue::Object(&token)],
                )?
                .i()
            })?;
            match status {
                1 => return Ok(stream),
                0 => thread::sleep(Duration::from_millis(40)),
                _ => return Err(DISCONNECTED.into()),
            }
        }
        Err(DISCONNECTED.into())
    }

    impl Read for BluetoothStream {
        fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
            if buffer.is_empty() {
                return Ok(0);
            }
            let deadline = Instant::now() + Duration::from_secs(8);
            while self.cancel.active() && Instant::now() < deadline {
                let bytes = adapter(|env, class, _| {
                    let token = env.new_string(&self.token)?;
                    let data = env
                        .call_static_method(
                            class,
                            "read",
                            "(Ljava/lang/String;I)[B",
                            &[JValue::Object(&token), JValue::Int(buffer.len() as i32)],
                        )?
                        .l()?;
                    if data.is_null() {
                        return Ok(None);
                    }
                    env.convert_byte_array(JByteArray::from(data)).map(Some)
                })
                .map_err(|_| disconnected())?
                .ok_or_else(disconnected)?;
                if !bytes.is_empty() {
                    let destination = buffer.get_mut(..bytes.len()).ok_or_else(disconnected)?;
                    destination.copy_from_slice(&bytes);
                    return Ok(bytes.len());
                }
                thread::sleep(Duration::from_millis(20));
            }
            Err(disconnected())
        }
    }

    impl Write for BluetoothStream {
        fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
            if !self.cancel.active() {
                return Err(disconnected());
            }
            let accepted = adapter(|env, class, _| {
                let token = env.new_string(&self.token)?;
                let bytes = env.byte_array_from_slice(buffer)?;
                env.call_static_method(
                    class,
                    "write",
                    "(Ljava/lang/String;[B)Z",
                    &[JValue::Object(&token), JValue::Object(&bytes)],
                )?
                .z()
            })
            .map_err(|_| disconnected())?;
            if !accepted {
                return Err(disconnected());
            }
            Ok(buffer.len())
        }

        fn flush(&mut self) -> io::Result<()> {
            // Android enqueues the frame. The central pulls it in small GATT
            // reads. Start the response timer only once those reads finish.
            let mut previous = i32::MAX;
            let mut progress = Instant::now();
            while self.cancel.active() && progress.elapsed() < Duration::from_secs(8) {
                let pending = adapter(|env, class, _| {
                    let token = env.new_string(&self.token)?;
                    env.call_static_method(
                        class,
                        "pending",
                        "(Ljava/lang/String;)I",
                        &[JValue::Object(&token)],
                    )?
                    .i()
                })
                .map_err(|_| disconnected())?;
                if pending < 0 {
                    break;
                }
                if pending == 0 {
                    return Ok(());
                }
                if pending < previous {
                    previous = pending;
                    progress = Instant::now();
                }
                thread::sleep(Duration::from_millis(20));
            }
            Err(disconnected())
        }
    }

    impl Drop for BluetoothStream {
        fn drop(&mut self) {
            let _ = adapter(|env, class, _| {
                let token = env.new_string(&self.token)?;
                env.call_static_method(
                    class,
                    "stop",
                    "(Ljava/lang/String;)V",
                    &[JValue::Object(&token)],
                )?;
                Ok(())
            });
        }
    }
}
