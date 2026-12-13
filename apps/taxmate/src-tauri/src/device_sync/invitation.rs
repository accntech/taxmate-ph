use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use std::net::Ipv4Addr;

const PREFIX: &str = "taxmate-pair:";
const INVALID: &str = "This QR code is not a TaxMate pairing invitation.";
const MAX_ADDRESSES: usize = 8;

#[derive(Debug, PartialEq, Eq)]
pub(super) enum Target {
    Lan { addresses: Vec<Ipv4Addr>, port: u16 },
    Bluetooth([u8; 16]),
}

#[derive(Debug, PartialEq, Eq)]
pub(super) struct Invitation {
    pub target: Target,
    pub public_key: [u8; 32],
    pub secret: [u8; 16],
}

impl Invitation {
    pub fn encode(&self) -> String {
        let mut bytes = vec![4];
        bytes.extend(self.public_key);
        bytes.extend(self.secret);
        match &self.target {
            Target::Lan { addresses, port } => {
                bytes.push(0);
                bytes.extend(port.to_be_bytes());
                for address in addresses {
                    bytes.extend(address.octets());
                }
            }
            Target::Bluetooth(service) => {
                bytes.push(1);
                bytes.extend(service);
            }
        }
        format!("{PREFIX}{}", URL_SAFE_NO_PAD.encode(bytes))
    }

    pub fn decode(text: &str) -> Result<Self, String> {
        let encoded = text
            .trim()
            .strip_prefix(PREFIX)
            .filter(|value| value.len() <= 128)
            .ok_or(INVALID)?;
        let decoded = URL_SAFE_NO_PAD.decode(encoded).map_err(|_| INVALID)?;
        let [4, rest @ ..] = decoded.as_slice() else {
            return Err(INVALID.into());
        };
        let (key, rest) = rest.split_at_checked(32).ok_or(INVALID)?;
        let (secret, channel) = rest.split_at_checked(16).ok_or(INVALID)?;
        let target = match channel {
            [0, high, low, addresses @ ..] => {
                let port = u16::from_be_bytes([*high, *low]);
                let chunks = addresses.chunks_exact(4);
                if port == 0
                    || !chunks.remainder().is_empty()
                    || !(1..=MAX_ADDRESSES).contains(&chunks.len())
                {
                    return Err(INVALID.into());
                }
                let addresses = chunks
                    .map(|chunk| Ipv4Addr::new(chunk[0], chunk[1], chunk[2], chunk[3]))
                    .collect();
                Target::Lan { addresses, port }
            }
            [1, uuid @ ..] => Target::Bluetooth(uuid.try_into().map_err(|_| INVALID)?),
            _ => return Err(INVALID.into()),
        };
        Ok(Self {
            target,
            public_key: key.try_into().map_err(|_| INVALID)?,
            secret: secret.try_into().map_err(|_| INVALID)?,
        })
    }
}

pub(super) fn lan_addresses() -> Result<Vec<Ipv4Addr>, String> {
    let addresses = super::discovery::invitation_addresses()?;
    if addresses.is_empty() {
        return Err("Connect to Wi-Fi or Ethernet before creating a LAN invitation.".into());
    }
    Ok(addresses.into_iter().take(MAX_ADDRESSES).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_both_transports_with_the_same_pin_and_secret() {
        for target in [
            Target::Lan {
                addresses: vec![[192, 168, 50, 5].into(), [10, 10, 1, 3].into()],
                port: 51234,
            },
            Target::Bluetooth([17; 16]),
        ] {
            let invite = Invitation {
                target,
                public_key: [7; 32],
                secret: [8; 16],
            };
            assert_eq!(Invitation::decode(&invite.encode()).unwrap(), invite);
        }
    }

    #[test]
    fn rejects_trailing_bytes_and_an_invalid_lan_port() {
        let invite = Invitation {
            target: Target::Lan {
                addresses: vec![[192, 168, 50, 5].into()],
                port: 0,
            },
            public_key: [7; 32],
            secret: [8; 16],
        };
        assert!(Invitation::decode(&invite.encode()).is_err());
        assert!(Invitation::decode("http://192.168.50.5:80").is_err());
        let invite = Invitation {
            target: Target::Bluetooth([17; 16]),
            ..invite
        };
        let encoded = invite.encode();
        let mut wire = URL_SAFE_NO_PAD
            .decode(encoded.strip_prefix(PREFIX).unwrap())
            .unwrap();
        wire.push(1);
        let trailing = format!("{PREFIX}{}", URL_SAFE_NO_PAD.encode(wire));
        assert!(Invitation::decode(&trailing).is_err());
    }
}

#[cfg(test)]
mod channel_tests {
    use super::super::protocol::{configure_tcp, Link, MESSAGE_LIMIT};
    use std::{
        net::{TcpListener, TcpStream},
        thread,
    };

    fn join(scan_secret: [u8; 16]) -> (Result<Link, String>, Result<Link, String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let key = [7; 32];
        let pin = hex::encode(curve25519_dalek::MontgomeryPoint::mul_base_clamped(key).to_bytes());
        let displayed = thread::spawn(move || {
            let (socket, _) = listener.accept().unwrap();
            configure_tcp(&socket).unwrap();
            Link::establish_stream(
                Box::new(socket),
                false,
                &key,
                None,
                false,
                Some(&[1; 16]),
                "TaxMate 111111",
            )
        });
        let scanned = TcpStream::connect(address).unwrap();
        configure_tcp(&scanned).unwrap();
        let scanned = Link::establish_stream(
            Box::new(scanned),
            true,
            &[8; 32],
            Some(&pin),
            false,
            Some(&scan_secret),
            "TaxMate 222222",
        );
        (displayed.join().unwrap(), scanned)
    }

    #[test]
    fn invitation_channel_binds_the_secret_and_still_requires_code_verification() {
        let (displayed, scanned) = join([1; 16]);
        let mut displayed = displayed.unwrap();
        let mut scanned = scanned.unwrap();
        assert!(!displayed.reconnect && !scanned.reconnect);
        assert_eq!(displayed.code, scanned.code);
        let responder = thread::spawn(move || {
            assert!(!displayed.approval(false).unwrap());
            assert_eq!(
                displayed.exchange(&vec![0; MESSAGE_LIMIT]).unwrap(),
                vec![1; MESSAGE_LIMIT]
            );
        });
        assert!(!scanned.approval(false).unwrap());
        assert_eq!(
            scanned.exchange(&vec![1; MESSAGE_LIMIT]).unwrap(),
            vec![0; MESSAGE_LIMIT]
        );
        responder.join().unwrap();

        let (displayed, scanned) = join([2; 16]);
        assert!(displayed.is_err() && scanned.is_err());
    }
}
