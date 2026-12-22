//! Reads the bytes of an image, and no more of them than an image has.

use super::ImageCacheError;
use crate::SharedUri;
use anyhow::{Result, anyhow};
use futures::AsyncReadExt as _;
use http_client::{
    AsyncBody, HttpClient, HttpRequestExt as _, RedirectPolicy, Request,
    http::header::CONTENT_LENGTH,
};
use std::{
    fs,
    io::{self, Read as _},
    path::Path,
    sync::Arc,
    time::Duration,
};

pub(super) const MAX_REMOTE_IMAGE_BYTES: u64 = 32 * 1024 * 1024;

/// From sending the request to the last byte of the answer.
const REMOTE_IMAGE_TIMEOUT: Duration = Duration::from_secs(60);

pub(super) const MAX_LOCAL_IMAGE_BYTES: u64 = 128 * 1024 * 1024;

/// Of an answer that says what went wrong only the first line is kept.
const MAX_ERROR_BODY_BYTES: u64 = 1024;

pub(super) fn read_local_image(path: &Path, max_bytes: u64) -> Result<Vec<u8>, ImageCacheError> {
    let too_large = || {
        io::Error::new(
            io::ErrorKind::FileTooLarge,
            format!(
                "image file {} exceeds the limit of {max_bytes} bytes",
                path.display()
            ),
        )
    };

    // Opening a named pipe can block forever, so check the file type first.
    let metadata = fs::metadata(path)?;
    if !metadata.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("image path {} is not a regular file", path.display()),
        )
        .into());
    }
    if metadata.len() > max_bytes {
        return Err(too_large().into());
    }

    // The file can grow after the metadata check, so cap the read too.
    let file = fs::File::open(path)?;
    let bytes = read_at_most(file, max_bytes, metadata.len() as usize)?.ok_or_else(too_large)?;
    Ok(bytes)
}

/// Returns `None` if `reader` holds more than `max_bytes`. Reads at most one byte past the limit.
fn read_at_most(
    reader: impl io::Read,
    max_bytes: u64,
    capacity: usize,
) -> io::Result<Option<Vec<u8>>> {
    let mut bytes = Vec::with_capacity(capacity);
    reader.take(max_bytes + 1).read_to_end(&mut bytes)?;
    Ok((bytes.len() as u64 <= max_bytes).then_some(bytes))
}

pub(super) async fn fetch_remote_image(
    client: Arc<dyn HttpClient>,
    uri: &SharedUri,
    max_bytes: u64,
) -> Result<Vec<u8>, ImageCacheError> {
    use anyhow::Context as _;

    let too_large = || {
        ImageCacheError::from(anyhow!(
            "image at {uri} exceeds the limit of {max_bytes} bytes"
        ))
    };

    let request = Request::get(uri.as_ref())
        .follow_redirects(RedirectPolicy::FollowAll)
        .timeout(REMOTE_IMAGE_TIMEOUT)
        .body(AsyncBody::default())
        .with_context(|| format!("building image request for {uri:?}"))?;
    let mut response = client
        .send(request)
        .await
        .with_context(|| format!("loading image asset from {uri:?}"))?;

    if !response.status().is_success() {
        let mut body = Vec::new();
        response
            .body_mut()
            .take(MAX_ERROR_BODY_BYTES)
            .read_to_end(&mut body)
            .await?;
        let mut body = String::from_utf8_lossy(&body).into_owned();
        let first_line = body.lines().next().unwrap_or("").trim_end();
        body.truncate(first_line.len());
        return Err(ImageCacheError::BadStatus {
            uri: uri.clone(),
            status: response.status(),
            body,
        });
    }

    // The header can be missing or wrong, so the capped read below still enforces the limit.
    let content_length = response
        .headers()
        .get(CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok());
    if content_length.is_some_and(|length| length > max_bytes) {
        return Err(too_large());
    }

    let mut body = Vec::new();
    response
        .body_mut()
        .take(max_bytes + 1)
        .read_to_end(&mut body)
        .await?;
    if body.len() as u64 > max_bytes {
        return Err(too_large());
    }
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::*;

    const CRATE_MANIFEST_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml");

    fn io_error_kind(result: Result<Vec<u8>, ImageCacheError>) -> io::ErrorKind {
        match result {
            Err(ImageCacheError::Io(error)) => error.kind(),
            other => panic!("expected an IO error, got {other:?}"),
        }
    }

    #[test]
    fn local_image_within_limit_is_read() {
        let path = Path::new(CRATE_MANIFEST_PATH);
        let length = fs::metadata(path).expect("manifest should exist").len();
        let bytes = read_local_image(path, length).expect("file at the limit should be read");
        assert_eq!(bytes.len() as u64, length);
    }

    #[test]
    fn local_image_over_limit_is_rejected() {
        let path = Path::new(CRATE_MANIFEST_PATH);
        let length = fs::metadata(path).expect("manifest should exist").len();
        assert_eq!(
            io_error_kind(read_local_image(path, length - 1)),
            io::ErrorKind::FileTooLarge
        );
    }

    struct UnreadableReader;

    impl io::Read for UnreadableReader {
        fn read(&mut self, _: &mut [u8]) -> io::Result<usize> {
            panic!("reader should not be read")
        }
    }

    #[test]
    fn local_read_stops_one_byte_past_the_limit() {
        let at_limit = io::Cursor::new(vec![0; 16]);
        let bytes = read_at_most(at_limit, 16, 0).expect("read should succeed");
        assert_eq!(bytes.map(|bytes| bytes.len()), Some(16));

        let over_limit = io::Cursor::new(vec![0; 17]).chain(UnreadableReader);
        let bytes = read_at_most(over_limit, 16, 0).expect("read should succeed");
        assert!(bytes.is_none());
    }

    #[test]
    fn local_image_must_be_a_regular_file() {
        assert_eq!(
            io_error_kind(read_local_image(
                Path::new(env!("CARGO_MANIFEST_DIR")),
                MAX_LOCAL_IMAGE_BYTES
            )),
            io::ErrorKind::InvalidInput
        );

        #[cfg(unix)]
        assert_eq!(
            io_error_kind(read_local_image(
                Path::new("/dev/zero"),
                MAX_LOCAL_IMAGE_BYTES
            )),
            io::ErrorKind::InvalidInput
        );
    }

    #[cfg(not(target_family = "wasm"))]
    mod remote {
        use super::*;
        use futures::{AsyncRead, executor::block_on};
        use http_client::{FakeHttpClient, RequestTimeout, Response};
        use std::{pin::Pin, task::Poll};

        fn test_uri() -> SharedUri {
            SharedUri::from("https://example.com/image.png")
        }

        fn client_with_response(
            status: u16,
            content_length: Option<u64>,
            body: impl Fn() -> AsyncBody + Send + Sync + 'static,
        ) -> Arc<dyn HttpClient> {
            let body = Arc::new(body);
            FakeHttpClient::create(move |_| {
                let body = body.clone();
                async move {
                    let mut response = Response::builder().status(status);
                    if let Some(content_length) = content_length {
                        response = response.header(CONTENT_LENGTH, content_length);
                    }
                    Ok(response.body(body())?)
                }
            })
        }

        fn assert_too_large(result: Result<Vec<u8>, ImageCacheError>) {
            match result {
                Err(ImageCacheError::Other(error)) => {
                    assert!(error.to_string().contains("exceeds the limit"), "{error}")
                }
                other => panic!("expected a size limit error, got {other:?}"),
            }
        }

        struct UnreadableBody;

        impl AsyncRead for UnreadableBody {
            fn poll_read(
                self: Pin<&mut Self>,
                _: &mut std::task::Context<'_>,
                _: &mut [u8],
            ) -> Poll<io::Result<usize>> {
                panic!("body should not be read")
            }
        }

        /// A body that panics if read past `prefix`. A broken read cap then fails the test
        /// instead of exhausting memory.
        fn prefix_then_unreadable(prefix: Vec<u8>) -> AsyncBody {
            AsyncBody::from_reader(futures::AsyncReadExt::chain(
                futures::io::Cursor::new(prefix),
                UnreadableBody,
            ))
        }

        #[test]
        fn reading_stops_one_byte_past_the_limit() {
            let client = client_with_response(200, None, || prefix_then_unreadable(vec![0; 1025]));
            assert_too_large(block_on(fetch_remote_image(client, &test_uri(), 1024)));
        }

        #[test]
        fn body_at_limit_is_accepted() {
            let limit = 16;
            let client = client_with_response(200, None, move || {
                AsyncBody::from_reader(futures::io::Cursor::new(vec![0; limit]))
            });
            let body = block_on(fetch_remote_image(client, &test_uri(), limit as u64))
                .expect("body at the limit should be accepted");
            assert_eq!(body.len(), limit);
        }

        #[test]
        fn oversized_content_length_is_rejected_before_reading() {
            let client =
                client_with_response(200, Some(1025), || AsyncBody::from_reader(UnreadableBody));
            assert_too_large(block_on(fetch_remote_image(client, &test_uri(), 1024)));
        }

        #[test]
        fn failure_status_reports_first_line_of_body() {
            let client = client_with_response(404, None, || {
                AsyncBody::from(b"not found\nmore details".as_slice())
            });
            match block_on(fetch_remote_image(client, &test_uri(), 1024)) {
                Err(ImageCacheError::BadStatus { uri, status, body }) => {
                    assert_eq!(uri, test_uri());
                    assert_eq!(status.as_u16(), 404);
                    assert_eq!(body, "not found");
                }
                other => panic!("expected a bad status error, got {other:?}"),
            }

            let client = client_with_response(500, None, || {
                prefix_then_unreadable(vec![b'a'; MAX_ERROR_BODY_BYTES as usize])
            });
            match block_on(fetch_remote_image(client, &test_uri(), 1024)) {
                Err(ImageCacheError::BadStatus { status, body, .. }) => {
                    assert_eq!(status.as_u16(), 500);
                    assert_eq!(body.len() as u64, MAX_ERROR_BODY_BYTES);
                }
                other => panic!("expected a bad status error, got {other:?}"),
            }
        }

        #[test]
        fn remote_image_request_has_timeout() {
            let timeout = Arc::new(std::sync::Mutex::new(None));
            let client = FakeHttpClient::create({
                let timeout = timeout.clone();
                move |request| {
                    *timeout.lock().unwrap() =
                        request.extensions().get::<RequestTimeout>().cloned();
                    async {
                        Ok(Response::builder()
                            .status(200)
                            .body(AsyncBody::from(vec![0]))?)
                    }
                }
            });
            block_on(fetch_remote_image(client, &test_uri(), 1024)).unwrap();
            assert_eq!(
                *timeout.lock().unwrap(),
                Some(RequestTimeout(REMOTE_IMAGE_TIMEOUT))
            );
        }
    }
}
