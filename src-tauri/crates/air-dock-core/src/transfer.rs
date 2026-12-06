use sha2::{Digest, Sha256};

use crate::protocol::DEFAULT_FILE_CHUNK_SIZE;

/// Splits a byte slice into fixed-size chunks and returns `(chunks, sha256_hex)`.
pub fn chunk_bytes(data: &[u8], chunk_size: usize) -> (Vec<&[u8]>, String) {
    let effective_size = if chunk_size == 0 {
        DEFAULT_FILE_CHUNK_SIZE
    } else {
        chunk_size
    };
    let mut hasher = Sha256::new();
    hasher.update(data);
    let sha256 = hex::encode(hasher.finalize());
    let chunks: Vec<&[u8]> = if data.is_empty() {
        vec![&[]]
    } else {
        data.chunks(effective_size).collect()
    };
    (chunks, sha256)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chunks_and_hashes_payload() {
        let payload = vec![42u8; 150_000];
        let (chunks, digest) = chunk_bytes(&payload, DEFAULT_FILE_CHUNK_SIZE);
        assert_eq!(chunks.len(), 3);
        assert_eq!(chunks[0].len(), 65_536);
        assert_eq!(chunks[2].len(), 150_000 - 2 * 65_536);
        assert_eq!(digest.len(), 64);
    }
}
