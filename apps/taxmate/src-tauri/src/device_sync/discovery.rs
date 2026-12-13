use if_addrs::{IfAddr, Interface};
use mdns_sd::{
    DaemonEvent, IfKind, Receiver, ResolvedService, ScopedIp, ServiceDaemon, ServiceEvent,
    ServiceInfo,
};
use std::{
    collections::BTreeMap,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

const SERVICE: &str = "_taxmate-pair._tcp.local.";
const VERSION: &str = "4";
const MAX_PEERS: usize = 64;

const PEER_LIFETIME: Duration = Duration::from_secs(135);

#[derive(Clone, PartialEq, Eq)]
pub(super) struct Peer {
    pub id: String,
    pub label: String,
    pub addr: SocketAddr,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct LanAddress {
    index: u32,
    ip: Ipv4Addr,
    mask: Ipv4Addr,
}

impl LanAddress {
    fn contains_peer(&self, remote: Ipv4Addr) -> bool {
        let mask = u32::from(self.mask);
        let network = u32::from(self.ip) & mask;
        let address = u32::from(remote);
        usable(remote)
            && remote != self.ip
            && address & mask == network
            && address != network
            && address != (network | !mask)
    }
}

fn usable(ip: Ipv4Addr) -> bool {
    !ip.is_loopback()
        && !ip.is_multicast()
        && !ip.is_broadcast()
        && !ip.is_unspecified()
        && ip.octets()[0] != 0
        && ip.octets()[0] < 224
}

#[cfg(target_os = "windows")]
fn eligible_interface(interface: &Interface) -> bool {
    use windows_sys::Win32::NetworkManagement::IpHelper::{GetIfEntry2, MIB_IF_ROW2};

    let Some(index) = interface.index else {
        return false;
    };
    let mut row = MIB_IF_ROW2 {
        InterfaceIndex: index,
        ..Default::default()
    };
    // The caller provides a writable row and Windows populates it for this interface index.
    let found = unsafe { GetIfEntry2(&mut row) } == 0;
    // IF_TYPE_ETHERNET_CSMACD and IF_TYPE_IEEE80211, with HardwareInterface set.
    found && matches!(row.Type, 6 | 71) && row.InterfaceAndOperStatusFlags._bitfield & 1 == 1
}

#[cfg(target_os = "macos")]
fn eligible_interface(interface: &Interface) -> bool {
    interface.name.starts_with("en")
}

#[cfg(target_os = "android")]
fn eligible_interface(interface: &Interface) -> bool {
    ["wlan", "eth"]
        .iter()
        .any(|prefix| interface.name.starts_with(prefix))
}

#[cfg(target_os = "linux")]
fn eligible_interface(interface: &Interface) -> bool {
    use std::path::Path;
    // Exclude virtual-only links such as tun, WireGuard and container bridges.
    Path::new("/sys/class/net")
        .join(&interface.name)
        .join("device")
        .exists()
}

#[cfg(not(any(
    target_os = "windows",
    target_os = "macos",
    target_os = "android",
    target_os = "linux"
)))]
fn eligible_interface(_interface: &Interface) -> bool {
    false
}

fn lan_addresses() -> Result<Vec<LanAddress>, String> {
    let mut addresses: Vec<_> = if_addrs::get_if_addrs()
        .map_err(|_| "Could not inspect the local network interfaces.")?
        .into_iter()
        .filter(|interface| {
            interface.is_oper_up() && !interface.is_p2p() && eligible_interface(interface)
        })
        .filter_map(|interface| match (interface.index, interface.addr) {
            (Some(index), IfAddr::V4(addr))
                if index != 0 && usable(addr.ip) && (1..=30).contains(&addr.prefixlen) =>
            {
                Some(LanAddress {
                    index,
                    ip: addr.ip,
                    mask: addr.netmask,
                })
            }
            _ => None,
        })
        .collect();
    addresses.sort_by_key(|address| (address.index, address.ip));
    addresses.dedup();
    Ok(addresses)
}

pub(super) fn invitation_addresses() -> Result<Vec<Ipv4Addr>, String> {
    lan_addresses().map(|addresses| addresses.into_iter().map(|address| address.ip).collect())
}

pub(super) fn require_local_network_permission() -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        android::check_permission()?;
    }
    Ok(())
}

fn source_for(interfaces: &[LanAddress], remote: Ipv4Addr) -> Option<Ipv4Addr> {
    if interfaces.iter().any(|interface| interface.ip == remote) {
        return None;
    }
    let mut candidates = interfaces
        .iter()
        .filter(|interface| interface.contains_peer(remote));
    let source = candidates.next()?;
    // Shared prefixes are ambiguous when attached to separate networks.
    candidates
        .all(|interface| interface.index == source.index)
        .then_some(source.ip)
}

pub(super) fn local_source(remote: IpAddr) -> Option<Ipv4Addr> {
    let IpAddr::V4(remote) = remote else {
        return None;
    };
    source_for(&lan_addresses().ok()?, remote)
}

pub(super) fn is_local(remote: IpAddr) -> bool {
    local_source(remote).is_some()
}

pub(super) fn is_local_connection(local: IpAddr, remote: IpAddr) -> bool {
    let (IpAddr::V4(local), IpAddr::V4(remote)) = (local, remote) else {
        return false;
    };
    let Ok(addresses) = lan_addresses() else {
        return false;
    };
    let Some(source) = source_for(&addresses, remote) else {
        return false;
    };
    let source_index = addresses
        .iter()
        .find(|address| address.ip == source)
        .map(|address| address.index);
    addresses.iter().any(|interface| {
        Some(interface.index) == source_index
            && interface.ip == local
            && interface.contains_peer(remote)
    })
}

pub(super) struct Discovery {
    daemon: ServiceDaemon,
    interfaces: Vec<LanAddress>,
    peers: Arc<Mutex<PeerList>>,
    stop: flume::Sender<()>,
    advertised: Option<String>,
    #[cfg(target_os = "android")]
    _multicast: android::MulticastLock,
}

impl Discovery {
    pub fn start(changed: tauri::async_runtime::Sender<()>) -> Result<Self, String> {
        #[cfg(target_os = "android")]
        let multicast = android::MulticastLock::acquire()?;
        let interfaces = lan_addresses()?;
        if interfaces.is_empty() {
            return Err(
                "Connect to Wi-Fi or Ethernet with an IPv4 address to find nearby devices.".into(),
            );
        }
        let daemon = ServiceDaemon::new().map_err(discovery_error)?;
        let result = (|| {
            daemon
                .disable_interface(IfKind::All)
                .map_err(discovery_error)?;
            for interface in &interfaces {
                daemon
                    .enable_interface(IfKind::Addr(IpAddr::V4(interface.ip)))
                    .map_err(discovery_error)?;
            }
            let network = daemon.monitor().map_err(discovery_error)?;
            let events = daemon.browse(SERVICE).map_err(discovery_error)?;
            Ok((events, network))
        })();
        let (events, network) = match result {
            Ok(receivers) => receivers,
            Err(error) => {
                let _ = daemon.shutdown();
                return Err(error);
            }
        };
        let peers = Arc::new(Mutex::new(PeerList::default()));
        let (stop, stopped) = flume::bounded(1);
        let (worker_peers, worker_interfaces) = (peers.clone(), interfaces.clone());
        if thread::Builder::new()
            .name("taxmate-discovery".into())
            .spawn(move || {
                collect_peers(
                    events,
                    network,
                    stopped,
                    &worker_peers,
                    &worker_interfaces,
                    changed,
                );
            })
            .is_err()
        {
            let _ = daemon.shutdown();
            return Err("Could not start nearby device discovery.".into());
        }
        Ok(Self {
            daemon,
            interfaces,
            peers,
            stop,
            advertised: None,
            #[cfg(target_os = "android")]
            _multicast: multicast,
        })
    }

    pub fn peers(&self) -> Vec<Peer> {
        if !lan_addresses().is_ok_and(|addresses| addresses == self.interfaces) {
            return Vec::new();
        }
        let Ok(peers) = self.peers.lock() else {
            return Vec::new();
        };
        let now = Instant::now();
        let nearby = peers
            .entries
            .values()
            .filter(|(_, expires)| *expires > now)
            .map(|(peer, _)| peer.clone());
        #[cfg(all(debug_assertions, target_os = "android"))]
        let nearby = nearby.chain(peers.emulator.clone());
        nearby.collect()
    }

    pub fn advertise(&mut self, port: u16) -> Result<String, String> {
        if port == 0 || lan_addresses()? != self.interfaces {
            return Err(
                "The local network changed. Close and reopen nearby device discovery.".into(),
            );
        }

        let mut random = [0; 16];
        getrandom::fill(&mut random).map_err(|_| "Could not generate a temporary device label.")?;
        let token = hex::encode(random);
        let label = format!("TaxMate {}", token[..6].to_ascii_uppercase());
        let instance = format!("TaxMate-{token}");
        let hostname = format!("taxmate-{token}.local.");
        let addresses: Vec<_> = self
            .interfaces
            .iter()
            .map(|interface| IpAddr::V4(interface.ip))
            .collect();
        let properties = [("version", VERSION), ("label", &label)];
        let mut service = ServiceInfo::new(
            SERVICE,
            &instance,
            &hostname,
            addresses.as_slice(),
            port,
            &properties[..],
        )
        .map_err(discovery_error)?;
        service.set_interfaces(
            self.interfaces
                .iter()
                .map(|interface| IfKind::Addr(IpAddr::V4(interface.ip)))
                .collect(),
        );
        // A random 128-bit instance and hostname stay unique without DNS-SD conflict renaming.
        service.set_requires_probe(false);
        let fullname = service.get_fullname().to_owned();
        self.stop_advertising();
        self.daemon.register(service).map_err(discovery_error)?;
        self.advertised = Some(fullname);
        Ok(label)
    }

    pub fn stop_advertising(&mut self) {
        if let Some(fullname) = self.advertised.take() {
            let _ = self.daemon.unregister(&fullname);
        }
    }
}

impl Drop for Discovery {
    fn drop(&mut self) {
        let _ = self.stop.try_send(());
        self.stop_advertising();
        let _ = self.daemon.stop_browse(SERVICE);
        let _ = self.daemon.shutdown();
    }
}

#[derive(Default)]
struct PeerList {
    entries: BTreeMap<String, (Peer, Instant)>,
    #[cfg(all(debug_assertions, target_os = "android"))]
    emulator: Option<Peer>,
}

impl PeerList {
    fn expire(&mut self, now: Instant) -> bool {
        let before = self.entries.len();
        self.entries.retain(|_, (_, expires)| *expires > now);
        self.entries.len() != before
    }

    fn update(&mut self, id: String, peer: Option<Peer>, now: Instant) -> bool {
        let previous = self.entries.remove(&id);
        let Some(peer) = peer else {
            return previous.is_some();
        };
        if self.entries.len() >= MAX_PEERS {
            return false;
        }
        // A repeated announcement renews the deadline without waking the dialog.
        let changed = previous.as_ref().map(|(old, _)| old) != Some(&peer);
        self.entries.insert(id, (peer, now + PEER_LIFETIME));
        changed
    }
}

enum DiscoveryEvent {
    Service(ServiceEvent),
    Network(DaemonEvent),
    Deadline,
}

fn collect_peers(
    events: Receiver<ServiceEvent>,
    network: Receiver<DaemonEvent>,
    stopped: Receiver<()>,
    peers: &Mutex<PeerList>,
    interfaces: &[LanAddress],
    changed: tauri::async_runtime::Sender<()>,
) {
    use DiscoveryEvent::*;
    let mut deadline = None;
    #[cfg(all(debug_assertions, target_os = "android"))]
    let mut emulator = super::emulator::guest::Probe::start().map(|probe| (probe, Instant::now()));
    loop {
        // With no peers, block until mDNS reports a change or the dialog closes.
        // Only the debug Android emulator needs periodic UDP queries to its host.
        #[cfg(all(debug_assertions, target_os = "android"))]
        let next = deadline
            .into_iter()
            .chain(emulator.as_ref().map(|(_, at)| *at))
            .min();
        #[cfg(not(all(debug_assertions, target_os = "android")))]
        let next = deadline;
        let wait = flume::Selector::new()
            .recv(&stopped, |_| None)
            .recv(&network, |result| result.ok().map(Network))
            .recv(&events, |result| result.ok().map(Service));
        let event = match next {
            Some(at) => wait.wait_deadline(at).unwrap_or(Some(Deadline)),
            None => wait.wait(),
        };
        let Some(event) = event else { return };
        let now = Instant::now();
        let Ok(mut peers) = peers.lock() else { return };
        let mut notify = peers.expire(now);
        notify |= match event {
            Service(ServiceEvent::ServiceResolved(info)) => peers.update(
                info.get_fullname().to_ascii_lowercase(),
                resolve_peer(&info, interfaces),
                now,
            ),
            Service(ServiceEvent::ServiceRemoved(_, name)) => {
                peers.update(name.to_ascii_lowercase(), None, now)
            }
            Network(DaemonEvent::IpAdd(_) | DaemonEvent::IpDel(_)) => !peers.entries.is_empty(),
            _ => false,
        };
        #[cfg(all(debug_assertions, target_os = "android"))]
        if let Some((probe, at)) = &mut emulator {
            if now >= *at {
                let peer = probe.peer();
                notify |= peers.emulator != peer;
                peers.emulator = peer;
                *at = now + Duration::from_millis(600);
            }
        }
        deadline = peers.entries.values().map(|(_, expires)| *expires).min();
        drop(peers);
        if notify {
            let _ = changed.try_send(());
        }
    }
}

fn discovery_error(_error: mdns_sd::Error) -> String {
    "Could not start or update nearby device discovery. Check local network access.".into()
}

fn resolve_peer(info: &ResolvedService, interfaces: &[LanAddress]) -> Option<Peer> {
    if info.get_port() == 0 || info.get_property_val_str("version")? != VERSION {
        return None;
    }
    let id = info.get_fullname().to_ascii_lowercase();
    let token = id
        .strip_prefix("taxmate-")?
        .strip_suffix(&format!(".{SERVICE}"))?;
    if token.len() != 32 || !token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let label = format!("TaxMate {}", token[..6].to_ascii_uppercase());
    if info.get_property_val_str("label")? != label {
        return None;
    }
    let address = info
        .get_addresses()
        .iter()
        .filter_map(|address| {
            let ScopedIp::V4(address) = address else {
                return None;
            };
            let remote = *address.addr();
            let source = source_for(interfaces, remote)?;
            let source = interfaces.iter().find(|interface| interface.ip == source)?;
            address
                .interface_ids()
                .iter()
                .any(|id| id.index == source.index)
                .then_some(remote)
        })
        .min()?;
    Some(Peer {
        id,
        label,
        addr: SocketAddr::new(IpAddr::V4(address), info.get_port()),
    })
}

#[cfg(target_os = "android")]
mod android {
    use jni::{
        objects::{GlobalRef, JClass, JObject, JValue},
        JNIEnv, JavaVM,
    };

    const LOCAL_NETWORK: &str = "android.permission.ACCESS_LOCAL_NETWORK";

    pub(super) struct MulticastLock {
        vm: JavaVM,
        lock: GlobalRef,
    }

    impl MulticastLock {
        pub fn acquire() -> Result<Self, String> {
            let android = ndk_context::android_context();
            // Tao keeps the application context and JVM alive for the app's lifetime.
            let vm = unsafe { JavaVM::from_raw(android.vm().cast()) }
                .map_err(|_| "The Android runtime is unavailable.")?;

            let lock =
                {
                    let mut env = vm
                        .attach_current_thread()
                        .map_err(|_| "Could not start Android network discovery.")?;
                    let result =
                        env.with_local_frame(16, |env| -> jni::errors::Result<Option<GlobalRef>> {
                            let raw: jni::sys::jobject = android.context().cast();
                            // Borrow Tao's global reference without constructing an owned local reference.
                            let context = unsafe { &*std::ptr::from_ref(&raw).cast::<JObject>() };
                            if !has_local_network_permission(env, context)? {
                                request_local_network_permission(env, context)?;
                                return Ok(None);
                            }

                            let service = env.new_string("wifi")?;
                            let manager = env
                                .call_method(
                                    context,
                                    "getSystemService",
                                    "(Ljava/lang/String;)Ljava/lang/Object;",
                                    &[JValue::Object(&service)],
                                )?
                                .l()?;
                            let tag = env.new_string("TaxMate nearby devices")?;
                            let lock = env.call_method(
                        manager,
                        "createMulticastLock",
                        "(Ljava/lang/String;)Landroid/net/wifi/WifiManager$MulticastLock;",
                        &[JValue::Object(&tag)],
                    )?.l()?;
                            let lock = env.new_global_ref(lock)?;
                            env.call_method(lock.as_obj(), "acquire", "()V", &[])?;
                            Ok(Some(lock))
                        });
                    result
                        .map_err(|_| {
                            let _ = env.exception_clear();
                            "Could not start Android network discovery. Check local network access."
                        })?
                        .ok_or("Allow local network access and try again.")?
                };
            Ok(Self { vm, lock })
        }
    }

    impl Drop for MulticastLock {
        fn drop(&mut self) {
            if let Ok(mut env) = self.vm.attach_current_thread() {
                if env
                    .call_method(self.lock.as_obj(), "release", "()V", &[])
                    .is_err()
                {
                    let _ = env.exception_clear();
                }
            }
        }
    }

    pub(super) fn check_permission() -> Result<(), String> {
        let android = ndk_context::android_context();
        let vm = unsafe { JavaVM::from_raw(android.vm().cast()) }
            .map_err(|_| "The Android runtime is unavailable.")?;
        let mut env = vm
            .attach_current_thread()
            .map_err(|_| "Could not check local network access.")?;
        let result = env.with_local_frame(8, |env| -> jni::errors::Result<bool> {
            let raw: jni::sys::jobject = android.context().cast();
            let context = unsafe { &*std::ptr::from_ref(&raw).cast::<JObject>() };
            let granted = has_local_network_permission(env, context)?;
            if !granted {
                request_local_network_permission(env, context)?;
            }
            Ok(granted)
        });
        match result {
            Ok(true) => Ok(()),
            Ok(false) => Err("Allow local network access and try again.".into()),
            Err(_) => {
                let _ = env.exception_clear();
                Err("Could not check local network access.".into())
            }
        }
    }

    fn has_local_network_permission(
        env: &mut JNIEnv<'_>,
        context: &JObject<'_>,
    ) -> jni::errors::Result<bool> {
        let sdk = env
            .get_static_field("android/os/Build$VERSION", "SDK_INT", "I")?
            .i()?;
        if sdk < 37 {
            return Ok(true);
        }
        let info = env
            .call_method(
                context,
                "getApplicationInfo",
                "()Landroid/content/pm/ApplicationInfo;",
                &[],
            )?
            .l()?;
        if env.get_field(info, "targetSdkVersion", "I")?.i()? < 37 {
            return Ok(true);
        }
        let permission = env.new_string(LOCAL_NETWORK)?;
        let result = env.call_method(
            context,
            "checkSelfPermission",
            "(Ljava/lang/String;)I",
            &[JValue::Object(&permission)],
        )?;
        Ok(result.i()? == 0)
    }

    fn request_local_network_permission(
        env: &mut JNIEnv<'_>,
        context: &JObject<'_>,
    ) -> jni::errors::Result<()> {
        let loader = env
            .call_method(context, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?
            .l()?;
        let name = env.new_string("ph.taxmate.desktop.MainActivity")?;
        let activity = env
            .call_method(
                loader,
                "loadClass",
                "(Ljava/lang/String;)Ljava/lang/Class;",
                &[JValue::Object(&name)],
            )?
            .l()?;
        env.call_static_method(
            JClass::from(activity),
            "requestLocalNetworkPermission",
            "()V",
            &[],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::{source_for, LanAddress, Peer, PeerList, PEER_LIFETIME};
    use std::net::Ipv4Addr;
    use std::time::{Duration, Instant};

    fn network(index: u32, address: [u8; 4]) -> LanAddress {
        LanAddress {
            index,
            ip: address.into(),
            mask: [255, 255, 255, 0].into(),
        }
    }

    #[test]
    fn discovery_worker_emits_once_for_arrival_and_once_for_removal() {
        use super::{collect_peers, SERVICE, VERSION};
        use mdns_sd::{InterfaceId, ScopedIp, ScopedIpV4, ServiceEvent, ServiceInfo};
        use std::sync::Mutex;

        let properties = [("version", VERSION), ("label", "TaxMate ABCDEF")];
        let mut info = ServiceInfo::new(
            SERVICE,
            "TaxMate-abcdef0123456789abcdef0123456789",
            "device.local.",
            "192.168.50.8",
            12345,
            &properties[..],
        )
        .unwrap()
        .as_resolved_service();
        info.addresses = [ScopedIp::V4(ScopedIpV4::new(
            Ipv4Addr::new(192, 168, 50, 8),
            InterfaceId {
                name: "en0".into(),
                index: 1,
            },
        ))]
        .into();
        let removed = ServiceEvent::ServiceRemoved(SERVICE.into(), info.fullname.clone());
        let resolved = ServiceEvent::ServiceResolved(Box::new(info));
        let (send, events) = flume::unbounded();
        for event in [resolved.clone(), resolved, removed.clone(), removed] {
            send.send(event).unwrap();
        }
        drop(send);
        let (_monitor, monitor) = flume::bounded(1);
        let (_stop, stopped) = flume::bounded(1);
        let (changed, mut receiver) = tauri::async_runtime::channel(8);
        let peers = Mutex::new(PeerList::default());
        collect_peers(
            events,
            monitor,
            stopped,
            &peers,
            &[network(1, [192, 168, 50, 4])],
            changed,
        );
        assert!(peers.lock().unwrap().entries.is_empty());
        receiver.try_recv().unwrap();
        receiver.try_recv().unwrap();
        assert!(receiver.try_recv().is_err());
    }

    #[test]
    fn nearby_changes_notify_but_duplicate_announcements_only_renew_expiry() {
        let mut peers = PeerList::default();
        let now = Instant::now();
        let mut peer = Peer {
            id: "peer".into(),
            label: "TaxMate ABCDEF".into(),
            addr: ([192, 168, 50, 8], 12345).into(),
        };
        let id = peer.id.clone();
        assert!(peers.update(id.clone(), Some(peer.clone()), now));
        let later = now + Duration::from_secs(5);
        assert!(!peers.update(id.clone(), Some(peer.clone()), later));
        assert!(!peers.expire(now + PEER_LIFETIME));
        assert!(peers.expire(later + PEER_LIFETIME));
        assert!(!peers.expire(later + PEER_LIFETIME));
        assert!(peers.update(id.clone(), Some(peer.clone()), later));
        peer.addr.set_port(54321);
        assert!(peers.update(id.clone(), Some(peer), later));
        assert!(peers.update(id.clone(), None, later));
        assert!(!peers.update(id, None, later));
    }

    #[test]
    fn accepts_only_usable_neighbors_on_the_direct_subnet() {
        let local = network(1, [192, 168, 50, 4]);
        assert_eq!(
            source_for(std::slice::from_ref(&local), [192, 168, 50, 8].into()),
            Some(local.ip)
        );
        for remote in [
            [192, 168, 50, 0],
            [192, 168, 50, 4],
            [192, 168, 50, 255],
            [192, 168, 51, 8],
            [127, 0, 0, 1],
            [224, 0, 0, 251],
        ] {
            assert_eq!(
                source_for(std::slice::from_ref(&local), Ipv4Addr::from(remote)),
                None
            );
        }
    }

    #[test]
    fn rejects_overlapping_local_networks_when_the_route_is_ambiguous() {
        let interfaces = [network(1, [10, 0, 0, 4]), network(2, [10, 0, 0, 6])];
        assert_eq!(source_for(&interfaces, [10, 0, 0, 8].into()), None);
    }
}
