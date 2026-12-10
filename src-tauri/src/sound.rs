//! Captures the sound of the page. Safari's engine gives scripts silence for most streaming
//! sites, so macOS is asked for it instead: a tap on this app's own sound, and nothing else's.

use std::ffi::{CStr, c_void};
use std::ptr::{NonNull, null};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{AnyThread, msg_send, sel};
use objc2_core_audio::*;
use objc2_core_audio_types::{AudioBufferList, AudioStreamBasicDescription, AudioTimeStamp};
use objc2_core_foundation::CFDictionary;
use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSString, NSUUID};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Manager, State};

const CHECK_EVERY: Duration = Duration::from_secs(1);
/// 20 ms of stereo sound at 48 kHz.
const PACKET_SAMPLES: usize = 960 * 2;

/// Tells the running capture, if any, to stop.
#[derive(Default)]
pub struct Sound(Mutex<Arc<AtomicBool>>);

/// Sends packets of 32-bit floats: the sample rate, then interleaved stereo sound.
#[tauri::command]
pub fn sound_start(app: AppHandle, sound: State<Sound>, channel: Channel<InvokeResponseBody>) {
    let stopped = Arc::new(AtomicBool::new(false));
    std::mem::replace(&mut *sound.0.lock().unwrap(), stopped.clone()).store(true, Ordering::Relaxed);
    std::thread::spawn(move || capture(&app, &stopped, &channel));
}

#[tauri::command]
pub fn sound_stop(sound: State<Sound>) {
    sound.0.lock().unwrap().store(true, Ordering::Relaxed);
}

/// The page's sound comes and goes with the process that plays it, so keep looking for it.
fn capture(app: &AppHandle, stopped: &AtomicBool, channel: &Channel<InvokeResponseBody>) {
    let (samples, received) = mpsc::channel::<Vec<f32>>();
    let mut tap: Option<Tap> = None;
    let mut packet: Vec<u8> = Vec::new();
    let mut checked: Option<Instant> = None;

    while !stopped.load(Ordering::Relaxed) {
        if checked.is_none_or(|at| at.elapsed() >= CHECK_EVERY) {
            checked = Some(Instant::now());
            let source = player_process(app).and_then(audio_object);
            if tap.as_ref().map(|tap| tap.source) != source {
                drop(tap.take()); // Let go of the old one first.
                packet.clear();
                tap = source.and_then(|source| Tap::start(source, samples.clone()));
            }
        }
        match received.recv_timeout(CHECK_EVERY) {
            Ok(sound) => {
                let Some(tap) = &tap else { continue };
                if packet.is_empty() {
                    packet.extend((tap.sample_rate as f32).to_le_bytes());
                }
                packet.extend(sound.iter().flat_map(|sample| sample.to_le_bytes()));
                if packet.len() >= PACKET_SAMPLES * size_of::<f32>()
                    && channel.send(InvokeResponseBody::Raw(std::mem::take(&mut packet))).is_err()
                {
                    return;
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

/// The process playing the page's sound. WebKit keeps one per app, shared with no other app.
fn player_process(app: &AppHandle) -> Option<i32> {
    let (send, receive) = mpsc::channel();
    app.get_webview(crate::page::PAGE)?
        .with_webview(move |view| {
            let view: Option<&AnyObject> = unsafe { view.inner().cast::<AnyObject>().as_ref() };
            let pid = view.and_then(|view| unsafe {
                let known: bool = msg_send![view, respondsToSelector: sel!(_gpuProcessIdentifier)];
                known.then(|| -> i32 { msg_send![view, _gpuProcessIdentifier] })
            });
            let _ = send.send(pid);
        })
        .ok()?;
    receive.recv_timeout(CHECK_EVERY).ok().flatten().filter(|pid| *pid > 0)
}

fn address(selector: u32) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress {
        mSelector: selector,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain,
    }
}

/// Reads a fixed-size property. `T` must be the plain C type the property holds.
unsafe fn read<T: Copy, Q>(object: AudioObjectID, selector: u32, qualifier: Option<&Q>) -> Option<T> {
    let mut value = std::mem::MaybeUninit::<T>::zeroed();
    let mut size = size_of::<T>() as u32;
    let status = unsafe {
        AudioObjectGetPropertyData(
            object,
            NonNull::from(&address(selector)),
            qualifier.map_or(0, |_| size_of::<Q>() as u32),
            qualifier.map_or(null(), |qualifier| std::ptr::from_ref(qualifier).cast()),
            NonNull::from(&mut size),
            NonNull::from(&mut value).cast::<c_void>(),
        )
    };
    (status == 0).then(|| unsafe { value.assume_init() })
}

/// Exists only once the process has made a sound.
fn audio_object(pid: i32) -> Option<AudioObjectID> {
    let system = kAudioObjectSystemObject as AudioObjectID;
    let object = unsafe { read(system, kAudioHardwarePropertyTranslatePIDToProcessObject, Some(&pid)) };
    object.filter(|object| *object != kAudioObjectUnknown)
}

struct Tap {
    source: AudioObjectID,
    sample_rate: f64,
    tap: AudioObjectID,
    device: AudioObjectID,
    reader: AudioDeviceIOProcID,
}

impl Tap {
    fn start(source: AudioObjectID, samples: Sender<Vec<f32>>) -> Option<Self> {
        let id = NSUUID::new();
        let mut started = Self { source, sample_rate: 0.0, tap: 0, device: 0, reader: None };
        // Anything that fails below drops `started`, which undoes what came before.
        unsafe {
            let processes = NSArray::from_retained_slice(&[NSNumber::new_u32(source)]);
            let description: Retained<CATapDescription> =
                msg_send![CATapDescription::alloc(), initStereoMixdownOfProcesses: &*processes];
            let _: () = msg_send![&description, setUUID: &*id];
            let _: () = msg_send![&description, setPrivate: true];
            if AudioHardwareCreateProcessTap(Some(&description), &mut started.tap) != 0 {
                return None;
            }
            let format: AudioStreamBasicDescription = read(started.tap, kAudioTapPropertyFormat, None::<&()>)?;
            started.sample_rate = format.mSampleRate;

            let tap_id = id.UUIDString();
            let tap: Retained<NSDictionary<NSString, AnyObject>> =
                NSDictionary::from_slices(&[&*key(kAudioSubTapUIDKey)], &[tap_id.as_ref()]);
            let device = NSDictionary::<NSString, AnyObject>::from_slices(
                &[
                    &*key(kAudioAggregateDeviceUIDKey),
                    &*key(kAudioAggregateDeviceNameKey),
                    &*key(kAudioAggregateDeviceIsPrivateKey),
                    &*key(kAudioAggregateDeviceTapAutoStartKey),
                    &*key(kAudioAggregateDeviceTapListKey),
                ],
                &[
                    NSUUID::new().UUIDString().as_ref(),
                    NSString::from_str("WebsiteRecX").as_ref(),
                    NSNumber::new_bool(true).as_ref(),
                    NSNumber::new_bool(true).as_ref(),
                    NSArray::from_slice(&[&*tap]).as_ref(),
                ],
            );
            // NSDictionary and CFDictionary are the same thing.
            let device: &CFDictionary = &*Retained::as_ptr(&device).cast();
            if AudioHardwareCreateAggregateDevice(device, NonNull::from(&mut started.device)) != 0 {
                return None;
            }

            let reader = RcBlock::new(
                move |_: NonNull<AudioTimeStamp>,
                      input: NonNull<AudioBufferList>,
                      _: NonNull<AudioTimeStamp>,
                      _: NonNull<AudioBufferList>,
                      _: NonNull<AudioTimeStamp>| {
                    let input = input.as_ref();
                    let buffer = &input.mBuffers[0];
                    if input.mNumberBuffers == 0 || buffer.mNumberChannels != 2 || buffer.mData.is_null() {
                        return;
                    }
                    let length = buffer.mDataByteSize as usize / size_of::<f32>();
                    let sound = std::slice::from_raw_parts(buffer.mData.cast::<f32>(), length);
                    let _ = samples.send(sound.to_vec());
                },
            );
            let made = AudioDeviceCreateIOProcIDWithBlock(
                NonNull::from(&mut started.reader),
                started.device,
                None,
                RcBlock::as_ptr(&reader),
            );
            (made == 0 && AudioDeviceStart(started.device, started.reader) == 0).then_some(started)
        }
    }
}

impl Drop for Tap {
    fn drop(&mut self) {
        unsafe {
            if self.reader.is_some() {
                AudioDeviceStop(self.device, self.reader);
                AudioDeviceDestroyIOProcID(self.device, self.reader);
            }
            if self.device != 0 {
                AudioHardwareDestroyAggregateDevice(self.device);
            }
            if self.tap != 0 {
                AudioHardwareDestroyProcessTap(self.tap);
            }
        }
    }
}

fn key(key: &CStr) -> Retained<NSString> {
    NSString::from_str(&key.to_string_lossy())
}
