use super::{SftpUploadPlan, SubmissionError};
use ssh2::Session;
use std::{fs, io, net::TcpStream, path::Path, time::Duration};

pub(super) fn upload(plan: &SftpUploadPlan) -> Result<(), SubmissionError> {
    let tcp = TcpStream::connect((plan.host.as_str(), plan.port))
        .map_err(|error| SubmissionError::new(format!("SFTP connection failed: {error}")))?;
    tcp.set_read_timeout(Some(Duration::from_secs(30)))?;
    tcp.set_write_timeout(Some(Duration::from_secs(30)))?;

    let mut session = Session::new()
        .map_err(|error| SubmissionError::new(format!("SFTP session failed: {error}")))?;
    session.set_tcp_stream(tcp);
    session
        .handshake()
        .map_err(|error| SubmissionError::new(format!("SFTP handshake failed: {error}")))?;
    session
        .userauth_password(&plan.username, &plan.password)
        .map_err(|error| SubmissionError::new(format!("SFTP authentication failed: {error}")))?;

    if !session.authenticated() {
        return Err(SubmissionError::new("SFTP authentication was rejected."));
    }

    let sftp = session
        .sftp()
        .map_err(|error| SubmissionError::new(format!("SFTP channel failed: {error}")))?;
    let mut local: Box<dyn io::Read> = match &plan.contents {
        Some(contents) => Box::new(io::Cursor::new(contents)),
        None => Box::new(fs::File::open(&plan.local_path)?),
    };
    let mut remote = sftp
        .create(Path::new(&plan.remote_path))
        .map_err(|error| SubmissionError::new(format!("SFTP upload create failed: {error}")))?;

    io::copy(&mut local, &mut remote)
        .map_err(|error| SubmissionError::new(format!("SFTP upload failed: {error}")))?;
    remote.close()
        .map_err(|error| SubmissionError::new(format!("SFTP upload close failed: {error}")))?;

    Ok(())
}
