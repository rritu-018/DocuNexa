//! Content-based file type detection and text extraction for files that carry
//! their own text (Office documents, spreadsheets, plain text).
//!
//! The browser's MIME type is never trusted. The filename is only consulted to
//! reject files whose extension contradicts their content.

use std::io::{Cursor, Read};

use calamine::{DataRef, Reader as _, Xlsx};
use quick_xml::events::Event;
use zip::ZipArchive;

use crate::legacy::{self, OLE_MAGIC, OleKind, ole_kind};

pub const PDF: &str = "application/pdf";
pub const TEXT: &str = "text/plain";
pub const DOCX: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
pub const XLSX: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
pub const PPTX: &str = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
pub const ODT: &str = "application/vnd.oasis.opendocument.text";
pub const ODS: &str = "application/vnd.oasis.opendocument.spreadsheet";
pub const DOC: &str = "application/msword";
pub const XLS: &str = "application/vnd.ms-excel";
pub const RTF: &str = "application/rtf";
pub const HEIC: &str = "image/heic";
pub const ODP: &str = "application/vnd.oasis.opendocument.presentation";

/// Total decompressed bytes accepted from one Office file (zip-bomb guard).
const MAX_UNPACKED_BYTES: u64 = 200 * 1024 * 1024;
/// Text kept from one file. Far beyond what any provider can read at once.
pub const MAX_TEXT_BYTES: usize = 8 * 1024 * 1024;

const UNSUPPORTED: &str = "Unsupported file type. Upload a PDF, an image (JPEG, PNG, WebP, TIFF, BMP, GIF, HEIC), an Office or OpenDocument file (DOCX, DOC, XLSX, XLS, PPTX, ODT, ODS, ODP), or a text file (TXT, RTF, CSV, JSON, XML, HTML, Markdown).";

pub fn is_image(mime: &str) -> bool {
    mime.starts_with("image/")
}

/// Detects an upload's real type, or explains why it cannot be processed.
pub fn detect_upload(filename: &str, bytes: &[u8]) -> Result<&'static str, String> {
    let ext = filename
        .rsplit_once('.')
        .map(|(_, e)| e.to_lowercase())
        .unwrap_or_default();
    if bytes.starts_with(OLE_MAGIC) && ole_kind(bytes) == Some(OleKind::Encrypted) {
        return Err(
            "The file is password-protected. Remove the password and upload it again.".into(),
        );
    }
    let mime = detect_mime(bytes).ok_or_else(|| match ext.as_str() {
        "ppt" => "Old .ppt files are not supported. Save the file as .pptx or PDF and upload it again."
            .to_string(),
        "doc" | "xls" => format!(
            "This .{ext} file is damaged or in a format that cannot be read. Save it as .{ext}x or PDF and upload it again."
        ),
        _ => UNSUPPORTED.to_string(),
    })?;
    // Text inside a ".pdf" or ".docx" means a corrupt or mislabelled file.
    const BINARY_EXTENSIONS: [&str; 20] = [
        "pdf", "jpg", "jpeg", "png", "webp", "tif", "tiff", "bmp", "gif", "docx", "xlsx", "pptx",
        "odt", "ods", "odp", "doc", "xls", "ppt", "heic", "zip",
    ];
    if mime == TEXT && BINARY_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!(
            "Unsupported file type. The content is not a valid .{ext} file."
        ));
    }
    if mime == PDF {
        let tail = &bytes[bytes.len().saturating_sub(2048)..];
        if !tail.windows(5).any(|w| w == b"%%EOF") {
            return Err("The PDF appears to be truncated or invalid.".into());
        }
    }
    Ok(mime)
}

/// Detects the real content type from the bytes alone.
pub fn detect_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"%PDF-") {
        return Some(PDF);
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some("image/png");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*") {
        return Some("image/tiff");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    // "BM" alone could be text; the reserved header bytes are always zero.
    if bytes.len() > 26 && bytes.starts_with(b"BM") && bytes[6..10] == [0; 4] {
        return Some("image/bmp");
    }
    if bytes.starts_with(b"PK\x03\x04") {
        return detect_office(bytes);
    }
    if bytes.starts_with(OLE_MAGIC) {
        return match ole_kind(bytes)? {
            OleKind::Word => Some(DOC),
            OleKind::Excel => Some(XLS),
            OleKind::Encrypted => None,
        };
    }
    if bytes.starts_with(b"{\\rtf") {
        return Some(RTF);
    }
    // iPhone photos: an ISO media file whose brand names the HEVC image format.
    if bytes.len() >= 12
        && &bytes[4..8] == b"ftyp"
        && [b"heic", b"heix", b"heim", b"heis", b"mif1"].contains(&bytes[8..12].try_into().ok()?)
    {
        return Some(HEIC);
    }
    decode_text(bytes).map(|_| TEXT)
}

fn detect_office(bytes: &[u8]) -> Option<&'static str> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).ok()?;
    for (entry, mime) in [
        ("word/document.xml", DOCX),
        ("xl/workbook.xml", XLSX),
        ("ppt/presentation.xml", PPTX),
    ] {
        if archive.index_for_name(entry).is_some() {
            return Some(mime);
        }
    }
    let mut declared = String::new();
    archive
        .by_name("mimetype")
        .ok()?
        .take(128)
        .read_to_string(&mut declared)
        .ok()?;
    [ODT, ODS, ODP].into_iter().find(|m| *m == declared.trim())
}

/// Decodes text files, or returns `None` for binary content.
pub fn decode_text(bytes: &[u8]) -> Option<String> {
    let text = if let Some((encoding, _)) = encoding_rs::Encoding::for_bom(bytes) {
        encoding.decode(bytes).0.into_owned()
    } else if let Ok(text) = std::str::from_utf8(bytes) {
        text.to_string()
    } else {
        // Spreadsheet programs still write CSV files in the Windows code page.
        encoding_rs::WINDOWS_1252.decode(bytes).0.into_owned()
    };
    let is_binary = text
        .chars()
        .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t' | '\u{c}' | '\u{85}'));
    (!is_binary && !text.trim().is_empty()).then_some(text)
}

/// Text per page (document), sheet (spreadsheet) or slide (presentation).
/// Blocking and CPU-bound: call from `spawn_blocking`.
pub fn office_pages(mime: &str, bytes: &[u8]) -> Result<Vec<String>, String> {
    let mut pages = match mime {
        DOC => vec![legacy::doc_text(bytes)?],
        XLS => legacy::xls_sheets(bytes)?,
        RTF => vec![legacy::rtf_text(bytes)],
        _ => zipped_pages(mime, bytes)?,
    };
    let mut budget = MAX_TEXT_BYTES;
    for page in &mut pages {
        if page.len() > budget {
            page.truncate(page.floor_char_boundary(budget));
        }
        budget -= page.len();
    }
    Ok(pages)
}

fn zipped_pages(mime: &str, bytes: &[u8]) -> Result<Vec<String>, String> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(damaged)?;
    check_unpacked_size(&mut archive)?;
    Ok(match mime {
        DOCX => {
            let names = entry_names(&archive);
            let part = |prefix: &str| {
                names
                    .iter()
                    .filter(|n| n.starts_with(prefix) && n.ends_with(".xml"))
                    .cloned()
                    .collect::<Vec<_>>()
            };
            let mut parts = part("word/header");
            parts.push("word/document.xml".into());
            parts.extend(part("word/footnotes"));
            parts.extend(part("word/footer"));
            let mut text = String::new();
            for name in parts {
                text.push_str(&xml_text(&read_entry(&mut archive, &name)?, "t")?);
                text.push('\n');
            }
            vec![text]
        }
        PPTX => {
            let mut slides: Vec<(u32, String)> = entry_names(&archive)
                .into_iter()
                .filter_map(|n| {
                    let number = n
                        .strip_prefix("ppt/slides/slide")?
                        .strip_suffix(".xml")?
                        .parse()
                        .ok()?;
                    Some((number, n))
                })
                .collect();
            slides.sort();
            slides
                .iter()
                .map(|(_, name)| xml_text(&read_entry(&mut archive, name)?, "t"))
                .collect::<Result<_, _>>()?
        }
        ODT | ODS | ODP => vec![xml_text(&read_entry(&mut archive, "content.xml")?, "p")?],
        XLSX => xlsx_sheets(bytes)?,
        other => return Err(format!("unsupported mime type {other}")),
    })
}

fn entry_names(archive: &ZipArchive<Cursor<&[u8]>>) -> Vec<String> {
    let mut names: Vec<String> = archive
        .file_names()
        .filter_map(|n| n.ok().map(|n| n.into_owned()))
        .collect();
    names.sort();
    names
}

fn damaged(err: impl std::fmt::Display) -> String {
    format!("The file is damaged or password-protected and could not be read ({err}).")
}

/// Declared sizes in a zip can lie, so entries are actually inflated (into
/// nothing) and counted before any parser sees them.
fn check_unpacked_size(archive: &mut ZipArchive<Cursor<&[u8]>>) -> Result<(), String> {
    let mut total = 0u64;
    for index in 0..archive.len() {
        let entry = archive.by_index(index).map_err(damaged)?;
        let mut limited = entry.take(MAX_UNPACKED_BYTES - total + 1);
        total += std::io::copy(&mut limited, &mut std::io::sink()).map_err(damaged)?;
        if total > MAX_UNPACKED_BYTES {
            return Err("The file unpacks to an unreasonable size and was not processed.".into());
        }
    }
    Ok(())
}

fn read_entry(archive: &mut ZipArchive<Cursor<&[u8]>>, name: &str) -> Result<String, String> {
    let mut xml = String::new();
    archive
        .by_name(name)
        .map_err(damaged)?
        .read_to_string(&mut xml)
        .map_err(damaged)?;
    Ok(xml)
}

/// Collects readable text from OOXML/ODF markup. `text_element` is the element
/// that holds text: `t` in OOXML, `p` (and headings) in OpenDocument. Table rows
/// become one line with tab-separated cells so labels stay next to values.
fn xml_text(xml: &str, text_element: &str) -> Result<String, String> {
    let mut reader = quick_xml::Reader::from_str(xml);
    let mut out = String::new();
    let (mut in_text, mut in_cell, mut skipped) = (0usize, 0usize, 0usize);
    let holds_text = |name: &str| name == text_element || (text_element == "p" && name == "h");
    loop {
        match reader.read_event().map_err(damaged)? {
            Event::Start(e) => match e.local_name().as_ref() {
                // Compatibility copies repeat the text of the preferred version.
                "Fallback" => skipped += 1,
                "tc" | "table-cell" => in_cell += 1,
                name if holds_text(name) => in_text += 1,
                _ => {}
            },
            Event::Empty(e) if skipped == 0 => match e.local_name().as_ref() {
                "tab" => out.push('\t'),
                "br" | "cr" | "line-break" => out.push('\n'),
                "s" => out.push(' '),
                "table-cell" => out.push('\t'),
                _ => {}
            },
            Event::Text(e) if in_text > 0 && skipped == 0 => out.push_str(&e.xml10_content()),
            Event::CData(e) if in_text > 0 && skipped == 0 => out.push_str(&e.xml10_content()),
            Event::GeneralRef(e) if in_text > 0 && skipped == 0 => {
                if let Some(c) = e.resolve_char_ref().map_err(damaged)? {
                    out.push(c);
                } else if let Some(s) = quick_xml::escape::resolve_predefined_entity(&e) {
                    out.push_str(s);
                }
            }
            Event::End(e) => {
                let name = e.local_name();
                let name = name.as_ref();
                if holds_text(name) {
                    in_text = in_text.saturating_sub(1);
                }
                match name {
                    "Fallback" => skipped = skipped.saturating_sub(1),
                    "tc" | "table-cell" => {
                        in_cell = in_cell.saturating_sub(1);
                        out.push('\t');
                    }
                    "tr" | "table-row" => out.push('\n'),
                    "p" | "h" if skipped == 0 => out.push(if in_cell > 0 { ' ' } else { '\n' }),
                    _ => {}
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(out)
}

pub fn date_text(value: &calamine::ExcelDateTime) -> String {
    match value.as_datetime() {
        Some(dt) if dt.time() == chrono::NaiveTime::MIN => dt.date().to_string(),
        Some(dt) => dt.to_string(),
        None => value.as_f64().to_string(),
    }
}

fn xlsx_sheets(bytes: &[u8]) -> Result<Vec<String>, String> {
    let mut book: Xlsx<_> = Xlsx::new(Cursor::new(bytes)).map_err(damaged)?;
    let mut sheets = Vec::new();
    for name in book.sheet_names() {
        let mut text = format!("Sheet: {name}\n");
        // Cells are streamed: materialising the used range would let one stray
        // cell in the last row allocate billions of empties.
        let Ok(mut cells) = book.worksheet_cells_reader(&name) else {
            continue; // chart sheets have no cells
        };
        let (mut row, mut col) = (0u32, 0u32);
        while let Some(cell) = cells.next_cell().map_err(damaged)? {
            let value = match cell.get_value() {
                DataRef::Empty => continue,
                DataRef::DateTime(d) => date_text(d),
                DataRef::String(s) => s.clone(),
                DataRef::SharedString(s) => s.to_string(),
                DataRef::Int(n) => n.to_string(),
                DataRef::Float(n) => n.to_string(),
                DataRef::Bool(b) => b.to_string(),
                other => format!("{other:?}"),
            };
            let (r, c) = cell.get_position();
            if r != row {
                text.push('\n');
                (row, col) = (r, 0);
            }
            for _ in 0..c.saturating_sub(col).min(50) {
                text.push('\t');
            }
            col = c;
            text.push_str(&value);
            if text.len() > MAX_TEXT_BYTES {
                break;
            }
        }
        sheets.push(text);
    }
    Ok(sheets)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn archive(entries: &[(&str, &str)]) -> Vec<u8> {
        let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, body) in entries {
            writer
                .start_file(*name, zip::write::SimpleFileOptions::default())
                .unwrap();
            writer.write_all(body.as_bytes()).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    #[test]
    fn detects_real_content() {
        assert_eq!(detect_mime(b"%PDF-1.7\n..."), Some(PDF));
        assert_eq!(detect_mime(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(detect_mime(b"\x89PNG\r\n\x1a\nxxxx"), Some("image/png"));
        assert_eq!(detect_mime(b"RIFF1234WEBP"), Some("image/webp"));
        assert_eq!(detect_mime(b"II*\0abcd"), Some("image/tiff"));
        // HTML is stored and served as inert text, never as text/html.
        assert_eq!(detect_mime(b"<html><script>alert(1)</script>"), Some(TEXT));
        assert_eq!(detect_mime("Größe,1".as_bytes()), Some(TEXT));
        assert_eq!(detect_mime(b"Gr\xf6\xdfe;1\n"), Some(TEXT));
        assert_eq!(detect_mime(&[0u8; 20]), None);
        assert_eq!(detect_mime(b"\x7fELF\x02\x01\x01\0\0"), None);
        assert_eq!(detect_mime(&archive(&[("evil.sh", "rm")])), None);
    }

    #[test]
    fn extension_must_not_contradict_content() {
        assert!(detect_upload("a.pdf", b"plain words").is_err());
        assert!(
            detect_upload("a.pdf", b"%PDF-1.7 no trailer")
                .unwrap_err()
                .contains("truncated")
        );
        assert!(
            detect_upload("old.doc", b"\xd0\xcf\x11\xe0\0\0")
                .unwrap_err()
                .contains(".docx")
        );
        assert_eq!(detect_upload("notes.md", b"# hi"), Ok(TEXT));
    }

    #[test]
    fn docx_text_keeps_table_rows_and_entities() {
        let bytes = archive(&[(
            "word/document.xml",
            r#"<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Smith &amp; Co</w:t></w:r></w:p>
            <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Asha &#x20B9;5</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>"#,
        )]);
        assert_eq!(detect_mime(&bytes), Some(DOCX));
        let pages = office_pages(DOCX, &bytes).unwrap();
        assert!(pages[0].contains("Smith & Co\n"), "{:?}", pages);
        assert!(pages[0].contains("Name \tAsha ₹5"), "{:?}", pages);
    }

    #[test]
    fn slides_are_ordered_numerically() {
        let slide = |t: &str| {
            format!(
                r#"<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>{t}</a:t></a:r></a:p></p:sld>"#
            )
        };
        let bytes = archive(&[
            ("ppt/presentation.xml", "<x/>"),
            ("ppt/slides/slide10.xml", &slide("ten")),
            ("ppt/slides/slide2.xml", &slide("two")),
        ]);
        assert_eq!(office_pages(PPTX, &bytes).unwrap(), ["two\n", "ten\n"]);
    }

    #[test]
    fn zip_bombs_are_refused() {
        let zeros = " ".repeat(70 * 1024 * 1024);
        let bytes = archive(&[
            ("word/document.xml", &zeros),
            ("word/a.xml", &zeros),
            ("word/b.xml", &zeros),
        ]);
        assert!(bytes.len() < 1024 * 1024);
        assert!(
            office_pages(DOCX, &bytes)
                .unwrap_err()
                .contains("unreasonable")
        );
    }
}
