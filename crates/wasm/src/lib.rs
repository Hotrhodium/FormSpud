//! Single-threaded synchronous bridge. JS fills the input buffer, then immediately
//! copies the output. Both buffers remain owned by Rust until the next invocation.
use std::cell::RefCell;
thread_local! {static BUFFER:RefCell<Vec<u8>>=const {RefCell::new(Vec::new())};}
#[no_mangle]
pub extern "C" fn prepare(len: usize) -> *mut u8 {
    BUFFER.with_borrow_mut(|b| {
        b.resize(len, 0);
        b.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn evaluate() -> *const u8 {
    BUFFER.with_borrow_mut(|b| {
        let output = formspud_engine::process(std::str::from_utf8(b).unwrap_or(""));
        *b = output.into_bytes();
        b.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    BUFFER.with_borrow(Vec::len)
}
