use std::{ffi::c_void, io::{self, Read, Write}, ptr, slice};

#[repr(C)]
struct Blob {
    length: u32,
    bytes: *mut u8,
}

#[link(name = "crypt32")]
extern "system" {
    fn CryptProtectData(input: *const Blob, description: *const u16, entropy: *const Blob,
        reserved: *mut c_void, prompt: *const c_void, flags: u32, output: *mut Blob) -> i32;
    fn CryptUnprotectData(input: *const Blob, description: *mut *mut u16, entropy: *const Blob,
        reserved: *mut c_void, prompt: *const c_void, flags: u32, output: *mut Blob) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    fn LocalFree(memory: *mut c_void) -> *mut c_void;
}

pub fn pipe(encrypt: bool) -> io::Result<()> {
    const MAX_PAYLOAD: u64 = 65536;
    const UI_FORBIDDEN: u32 = 0x1;
    let mut bytes = Vec::new();
    io::stdin().lock().take(MAX_PAYLOAD + 1).read_to_end(&mut bytes)?;
    if bytes.is_empty() || bytes.len() as u64 > MAX_PAYLOAD {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "invalid DPAPI stdin length"));
    }
    let input = Blob { length: bytes.len() as u32, bytes: bytes.as_mut_ptr() };
    let mut output = Blob { length: 0, bytes: ptr::null_mut() };
    // Windows owns the returned allocation until LocalFree. No machine-scope flag is supplied.
    let success = unsafe {
        if encrypt {
            CryptProtectData(&input, ptr::null(), ptr::null(), ptr::null_mut(), ptr::null(),
                UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&input, ptr::null_mut(), ptr::null(), ptr::null_mut(), ptr::null(),
                UI_FORBIDDEN, &mut output)
        }
    };
    if success == 0 {
        return Err(io::Error::last_os_error());
    }
    if output.bytes.is_null() {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "missing DPAPI output"));
    }
    let result = io::stdout().lock().write_all(unsafe {
        slice::from_raw_parts(output.bytes, output.length as usize)
    });
    unsafe { LocalFree(output.bytes.cast()) };
    result
}
