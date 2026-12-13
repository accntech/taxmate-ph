use crate::{app_data, app_data_secrets as secrets};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

// Keep device identity and trust out of portable taxpayer backups. Restoring
// another database also invalidates the local pins, even on the same machine.
const ENTRY: &str = "lan-pairing-v1";
const CHANGED: &str = "TaxMate data was restored. Reopen device pairing.";

#[derive(Serialize, Deserialize)]
struct Credentials {
    secret: [u8; 32],
    peers: BTreeMap<String, String>,
    epoch: Option<String>,
}

pub(super) struct Identity {
    root: PathBuf,
    credentials: Credentials,
}

fn database(root: &Path) -> Result<Connection, String> {
    Connection::open(root.join("device-pairing.sqlite3"))
        .map_err(|_| "Could not open paired devices.".into())
}

fn epoch(root: &Path) -> Result<Option<String>, String> {
    app_data::restore_epoch(&app_data::open_database(root)?)
        .map_err(|_| "Could not verify the current TaxMate data.".into())
}

impl Identity {
    pub fn load(root: &Path) -> Result<Self, String> {
        let _lease = app_data::lease(root, false)?;
        let current = epoch(root)?;
        let saved = secrets::get(&database(root)?, ENTRY)?
            .map(|value| serde_json::from_slice::<Credentials>(&value))
            .transpose()
            .map_err(|_| "Could not read paired devices.")?;
        let credentials = match saved {
            Some(saved) if saved.epoch == current => saved,
            _ => Credentials {
                secret: secrets::random()?,
                peers: BTreeMap::new(),
                epoch: current,
            },
        };
        Ok(Self {
            root: root.to_owned(),
            credentials,
        })
    }

    pub fn verify_epoch(&self) -> Result<(), String> {
        let _lease = app_data::lease(&self.root, false)?;
        if epoch(&self.root)? != self.credentials.epoch {
            return Err(CHANGED.into());
        }
        Ok(())
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn secret(&self) -> &[u8; 32] {
        &self.credentials.secret
    }
    pub fn peers(&self) -> &BTreeMap<String, String> {
        &self.credentials.peers
    }

    pub fn update(&mut self, id: &str, label: Option<&str>) -> Result<(), String> {
        let _lease = app_data::lease(&self.root, false)?;
        if epoch(&self.root)? != self.credentials.epoch {
            return Err(CHANGED.into());
        }
        let mut peers = self.peers().clone();
        if let Some(label) = label {
            peers.insert(id.to_owned(), label.to_owned());
        } else if peers.remove(id).is_none() {
            return Err("This device is no longer paired.".into());
        }
        let next = Credentials {
            peers,
            secret: self.credentials.secret,
            epoch: self.credentials.epoch.clone(),
        };
        let bytes = serde_json::to_vec(&next).map_err(|_| "Could not save paired devices.")?;
        secrets::put(&database(&self.root)?, ENTRY, bytes)?;
        self.credentials = next;
        Ok(())
    }
}

#[cfg(test)]
impl Identity {
    pub fn trust_in_memory(&mut self, key: &str) {
        self.credentials
            .peers
            .insert(key.into(), "Saved peer".into());
    }

    pub fn paired(id: &str) -> Self {
        Self {
            root: PathBuf::new(),
            credentials: Credentials {
                secret: [0; 32],
                peers: BTreeMap::from([(id.into(), "Saved peer".into())]),
                epoch: None,
            },
        }
    }
}
