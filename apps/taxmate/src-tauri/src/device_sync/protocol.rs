//! Authenticated Noise framing shared by LAN and Bluetooth.
use crate::app_data_secrets::random;
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::TcpStream,
    time::Duration,
};

const PROLOGUE: &[u8] =
    b"taxmate/ebir/profiles-drafts-finals-archive-history-xml-receipts-tin-relief-checklists-filing-reviews/v5";
const BAD_PEER: &str = "The other device could not be verified. Start pairing again.";
pub(super) const LOST: &str = "The device disconnected or stopped responding.";
pub(super) const ENDED: &str = "The other device ended sync.";
const GOODBYE: &[u8] = br#"{"disconnect":true}"#;
const HANDSHAKE_LIMIT: usize = 256;
pub(super) const MESSAGE_LIMIT: usize = 32 * 1024;
const FRAME_LIMIT: usize = MESSAGE_LIMIT + 16;

pub(super) trait Stream: Read + Write + Send {}
impl<T: Read + Write + Send> Stream for T {}

pub(super) fn configure_tcp(socket: &TcpStream) -> Result<(), String> {
    let timeout = Some(Duration::from_secs(5));
    socket.set_read_timeout(timeout).map_err(|_| LOST)?;
    socket.set_write_timeout(timeout).map_err(|_| LOST)?;
    socket.set_nodelay(true).map_err(|_| LOST.into())
}

pub(super) struct Link {
    socket: Box<dyn Stream>,
    pub initiator: bool,
    cipher: snow::TransportState,
    pub remote: String,
    pub label: String,
    pub code: String,
    pub binding: [u8; 32],
    pub reconnect: bool,
}

fn send(socket: &mut dyn Stream, bytes: &[u8]) -> Result<(), String> {
    socket
        .write_all(&(bytes.len() as u16).to_be_bytes())
        .map_err(|_| LOST)?;
    socket.write_all(bytes).map_err(|_| LOST)?;
    socket.flush().map_err(|_| LOST.into())
}

fn receive(socket: &mut dyn Stream, limit: usize) -> Result<Vec<u8>, String> {
    let mut header = [0; 2];
    socket.read_exact(&mut header).map_err(|_| LOST)?;
    let size = u16::from_be_bytes(header) as usize;
    if !(16..=limit).contains(&size) {
        return Err(BAD_PEER.into());
    }
    let mut frame = vec![0; size];
    socket.read_exact(&mut frame).map_err(|_| LOST)?;
    Ok(frame)
}

// Snow's default X25519 implementation accepts low-order inputs. A public
// test scalar divisible by the cofactor maps all such points to zero.
fn validate_public_key(bytes: &[u8]) -> Result<(), String> {
    let point = curve25519_dalek::MontgomeryPoint(bytes.try_into().map_err(|_| BAD_PEER)?);
    if point.mul_clamped([0; 32]).to_bytes() == [0; 32] {
        return Err(BAD_PEER.into());
    }
    Ok(())
}

fn commitment(binding: &[u8], initiator: bool, nonce: &[u8]) -> [u8; 32] {
    Sha256::new()
        .chain_update(b"taxmate/commit/v1")
        .chain_update(binding)
        .chain_update([initiator as u8])
        .chain_update(nonce)
        .finalize()
        .into()
}

impl Link {
    #[cfg(test)]
    pub fn establish(
        socket: TcpStream,
        initiator: bool,
        secret: &[u8; 32],
        pin: Option<&str>,
        label: &str,
    ) -> Result<Self, String> {
        configure_tcp(&socket)?;
        Self::establish_stream(
            Box::new(socket),
            initiator,
            secret,
            pin,
            pin.is_some(),
            None,
            label,
        )
    }

    pub fn establish_stream(
        mut socket: Box<dyn Stream>,
        initiator: bool,
        secret: &[u8; 32],
        pin: Option<&str>,
        mut reconnect: bool,
        invitation: Option<&[u8; 16]>,
        label: &str,
    ) -> Result<Self, String> {
        let mut prologue = PROLOGUE.to_vec();
        if let Some(invitation) = invitation {
            prologue.extend_from_slice(invitation);
        }
        let params = "Noise_XX_25519_ChaChaPoly_SHA256"
            .parse()
            .map_err(|_| BAD_PEER)?;
        let builder = snow::Builder::new(params)
            .local_private_key(secret)
            .map_err(|_| BAD_PEER)?
            .prologue(&prologue)
            .map_err(|_| BAD_PEER)?;
        let mut handshake = if initiator {
            builder.build_initiator()
        } else {
            builder.build_responder()
        }
        .map_err(|_| BAD_PEER)?;
        let mut buf = [0; HANDSHAKE_LIMIT];
        // XX authenticates the mode and both static keys in its transcript.
        for step in 0..3 {
            if (step % 2 == 0) == initiator {
                let mode = [reconnect as u8];
                let payload = if step == 0 { &mode[..] } else { &[] };
                let size = handshake
                    .write_message(payload, &mut buf)
                    .map_err(|_| BAD_PEER)?;
                send(socket.as_mut(), &buf[..size])?;
            } else {
                let frame = receive(socket.as_mut(), HANDSHAKE_LIMIT)?;
                // The first two XX messages start with a clear ephemeral key.
                if step < 2 {
                    validate_public_key(frame.get(..32).ok_or(BAD_PEER)?)?;
                }
                let size = handshake
                    .read_message(&frame, &mut buf)
                    .map_err(|_| BAD_PEER)?;
                if step > 0 {
                    validate_public_key(handshake.get_remote_static().ok_or(BAD_PEER)?)?;
                }
                match (step, &buf[..size]) {
                    (0, [flag @ 0..=1]) if invitation.is_none() || *flag == 0 => {
                        // An unattended recovery socket must never allow a fresh pairing.
                        if reconnect && *flag != 1 {
                            return Err(BAD_PEER.into());
                        }
                        reconnect = *flag == 1
                    }
                    (1, []) => {
                        // Verify the server's identity before revealing the client's static key.
                        if let Some(expected) = pin {
                            if hex::encode(handshake.get_remote_static().ok_or(BAD_PEER)?)
                                != expected
                            {
                                return Err("This is a different device. Check the selected device or pair again.".into());
                            }
                        }
                    }
                    (2, []) => {}
                    _ => return Err(BAD_PEER.into()),
                }
            }
        }
        let remote = hex::encode(handshake.get_remote_static().ok_or(BAD_PEER)?);
        if pin.is_some_and(|expected| expected != remote) {
            return Err(BAD_PEER.into());
        }
        let binding = handshake
            .get_handshake_hash()
            .try_into()
            .map_err(|_| BAD_PEER)?;
        let mut link = Self {
            remote,
            binding,
            reconnect,
            initiator,
            socket,
            cipher: handshake.into_transport_mode().map_err(|_| BAD_PEER)?,
            label: String::new(),
            code: String::new(),
        };
        let name = String::from_utf8(link.exchange(label.as_bytes())?).map_err(|_| BAD_PEER)?;
        let suffix = name.strip_prefix("TaxMate ").ok_or(BAD_PEER)?;
        if suffix.len() != 6 || !suffix.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err(BAD_PEER.into());
        }
        link.label = name;
        if !reconnect {
            link.code = link.compare(initiator)?;
        }
        Ok(link)
    }

    // Both roles commit before either opens. This prevents a peer from choosing
    // its contribution after learning the other side's random value.
    fn compare(&mut self, initiator: bool) -> Result<String, String> {
        let nonce = random::<32>()?;
        let expected = self.exchange(&commitment(&self.binding, initiator, &nonce))?;
        let other: [u8; 32] = self.exchange(&nonce)?.try_into().map_err(|_| BAD_PEER)?;
        if expected != commitment(&self.binding, !initiator, &other) {
            return Err(BAD_PEER.into());
        }
        let (first, second) = if initiator {
            (nonce, other)
        } else {
            (other, nonce)
        };
        let digest = Sha256::new()
            .chain_update(b"taxmate/compare/v1")
            .chain_update(self.binding)
            .chain_update(first)
            .chain_update(second)
            .finalize();
        let number = u32::from_be_bytes([digest[0], digest[1], digest[2], digest[3]]) % 1_000_000;
        Ok(format!("{number:06}"))
    }

    pub(super) fn exchange(&mut self, message: &[u8]) -> Result<Vec<u8>, String> {
        self.exchange_ordered(message, self.initiator)
    }

    // During idle either peer may write first. Only these tiny, fixed-size
    // frames can cross in flight. Bulk frames retain their usual ordering.
    pub(super) fn idle(&mut self, changed: bool, send_first: bool) -> Result<bool, String> {
        match self
            .exchange_ordered(if changed { b"wake" } else { b"ping" }, send_first)?
            .as_slice()
        {
            b"wake" => Ok(true),
            b"ping" => Ok(changed),
            _ => Err(BAD_PEER.into()),
        }
    }

    fn write_frame(&mut self, message: &[u8]) -> Result<(), String> {
        if message.len() > MESSAGE_LIMIT {
            return Err(BAD_PEER.into());
        }
        let mut buf = vec![0; message.len() + 16];
        let len = self
            .cipher
            .write_message(message, &mut buf)
            .map_err(|_| BAD_PEER)?;
        send(self.socket.as_mut(), &buf[..len])
    }

    fn exchange_ordered(&mut self, message: &[u8], send_first: bool) -> Result<Vec<u8>, String> {
        if send_first {
            self.write_frame(message)?;
        }
        let data = receive(self.socket.as_mut(), FRAME_LIMIT)?;
        let mut buf = vec![0; data.len()];
        let len = self
            .cipher
            .read_message(&data, &mut buf)
            .map_err(|_| BAD_PEER)?;
        buf.truncate(len);
        // An idle peer can disconnect and close before we write a response.
        if buf == GOODBYE {
            return Err(ENDED.into());
        }
        if !send_first {
            self.write_frame(message)?;
        }
        Ok(buf)
    }

    pub fn goodbye(&mut self) {
        let mut buf = [0; 64];
        if let Ok(len) = self.cipher.write_message(GOODBYE, &mut buf) {
            let _ = send(self.socket.as_mut(), &buf[..len]);
        }
    }

    pub fn approval(&mut self, approved: bool) -> Result<bool, String> {
        match self
            .exchange(if approved { b"approve" } else { b"wait" })?
            .as_slice()
        {
            b"approve" => Ok(true),
            b"wait" => Ok(false),
            _ => Err(BAD_PEER.into()),
        }
    }

    pub fn ready(&mut self) -> Result<(), String> {
        if self.exchange(b"ready")? != b"ready" {
            return Err(BAD_PEER.into());
        }
        Ok(())
    }
}
