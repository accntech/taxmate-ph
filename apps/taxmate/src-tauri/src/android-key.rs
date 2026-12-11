//! Calls the Android Keystore adapter through the application's class loader.
use jni::{
    objects::{JByteArray, JClass, JObject, JString, JValue},
    JNIEnv, JavaVM,
};

fn with_adapter<T>(
    call: impl for<'local> FnOnce(&mut JNIEnv<'local>, JClass<'local>) -> jni::errors::Result<T>,
) -> Result<T, String> {
    let android = ndk_context::android_context();
    // Tao holds the VM and the global application reference through the app lifetime.
    let vm = unsafe { JavaVM::from_raw(android.vm().cast()) }
        .map_err(|_| "The Android runtime is unavailable.")?;
    let mut env = vm
        .attach_current_thread()
        .map_err(|_| "Could not attach to the Android runtime.")?;
    let result = env.with_local_frame(16, |env| {
        let application_raw: jni::sys::jobject = android.context().cast();
        // JObject is repr(transparent) over jobject. Borrow Tao's global reference
        // for this call without constructing an owned local reference from it.
        let application = unsafe { &*std::ptr::from_ref(&application_raw).cast::<JObject>() };
        let loader = env
            .call_method(
                application,
                "getClassLoader",
                "()Ljava/lang/ClassLoader;",
                &[],
            )?
            .l()?;
        let name = env.new_string("ph.taxmate.desktop.TaxMateDataKey")?;
        let class = env
            .call_method(
                loader,
                "loadClass",
                "(Ljava/lang/String;)Ljava/lang/Class;",
                &[JValue::Object(&name)],
            )?
            .l()?;
        call(env, JClass::from(class))
    });
    result.map_err(|_| {
        let _ = env.exception_clear();
        "Could not access the TaxMate encryption key in Android Keystore.".into()
    })
}

pub(crate) fn install(key: &[u8]) -> Result<String, String> {
    if key.len() != 32 {
        return Err("Invalid TaxMate encryption key.".into());
    }
    with_adapter(|env, class| {
        let key = env.byte_array_from_slice(key)?;
        let envelope = env
            .call_static_method(
                class,
                "install",
                "([B)Ljava/lang/String;",
                &[JValue::Object(&key)],
            )?
            .l()?;
        let value = env.get_string(&JString::from(envelope))?.into();
        Ok(value)
    })
}

pub(crate) fn read(id: &str) -> Result<Vec<u8>, String> {
    if id.len() != 121 {
        return Err("Invalid Android Keystore key identifier.".into());
    }
    with_adapter(|env, class| {
        let envelope = env.new_string(id)?;
        let key = env
            .call_static_method(
                class,
                "read",
                "(Ljava/lang/String;)[B",
                &[JValue::Object(&envelope)],
            )?
            .l()?;
        env.convert_byte_array(JByteArray::from(key))
    })
}
